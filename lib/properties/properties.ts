import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { addressSchema, contactName, formatAddress } from "@/lib/crm/shared";
import {
  companies,
  contacts,
  jobs,
  pipelineStages,
  properties,
  type Address,
} from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";

export const PROPERTY_TYPES = [
  "single_family",
  "multi_family",
  "rental",
  "condo_townhome",
  "commercial",
  "church_nonprofit",
  "land",
  "other",
] as const;
export const PROPERTY_LABELS: Record<(typeof PROPERTY_TYPES)[number], string> =
  {
    single_family: "Single-family home",
    multi_family: "Multi-family (duplex, fourplex, apartments)",
    rental: "Rental house",
    condo_townhome: "Condo or townhome",
    commercial: "Commercial building",
    church_nonprofit: "Church or nonprofit",
    land: "Land or lot",
    other: "Other",
  };

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

export const propertyInput = z.object({
  contactId: z.uuid("Pick the owner or client."),
  name: optional(120),
  type: z.enum(PROPERTY_TYPES),
  neighborhood: optional(120),
  yearBuilt: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || (/^\d{4}$/.test(v) && +v >= 1600 && +v <= 2200),
      "Enter a year, like 1998.",
    )
    .transform((v) => (v ? Number(v) : null)),
  accessNotes: optional(1000),
  notes: optional(5000),
  address: addressSchema,
});
export type PropertyInput = z.infer<typeof propertyInput>;

// Street and ZIP decide whether two addresses are the same place.
const key = (a: Address) =>
  `${(a.line1 ?? "").trim().toLowerCase().replace(/\s+/g, " ")}|${(a.zip ?? "").slice(0, 5)}`;
export const propertyLabel = (p: { name: string | null; address: Address }) =>
  p.name || p.address.line1 || formatAddress(p.address) || "Property";

export async function createProperty(
  tx: Tx,
  ctx: TenantContext,
  input: PropertyInput,
) {
  const [c] = await tx
    .select({ companyId: contacts.companyId })
    .from(contacts)
    .where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt)));
  if (!c) return null;
  const [row] = await tx
    .insert(properties)
    .values({
      ...input,
      organizationId: ctx.organizationId,
      companyId: c.companyId,
    })
    .returning({ id: properties.id });
  await audit(tx, ctx, "property.create", { type: "property", id: row.id });
  return row.id;
}

export async function updateProperty(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  input: PropertyInput,
) {
  const [c] = await tx
    .select({ companyId: contacts.companyId })
    .from(contacts)
    .where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt)));
  if (!c) return false;
  const rows = await tx
    .update(properties)
    .set({ ...input, companyId: c.companyId, updatedAt: new Date() })
    .where(and(eq(properties.id, id), isNull(properties.deletedAt)))
    .returning({ id: properties.id });
  if (rows.length)
    await audit(tx, ctx, "property.update", { type: "property", id });
  return rows.length > 0;
}

export async function trashProperty(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(properties)
    .set({ deletedAt: new Date() })
    .where(and(eq(properties.id, id), isNull(properties.deletedAt)))
    .returning({ id: properties.id });
  if (rows.length)
    await audit(tx, ctx, "property.trash", { type: "property", id });
  return rows.length > 0;
}

export async function getProperty(tx: Tx, id: string) {
  const [r] = await tx
    .select({
      p: properties,
      first: contacts.firstName,
      last: contacts.lastName,
      companyName: companies.name,
    })
    .from(properties)
    .innerJoin(contacts, eq(contacts.id, properties.contactId))
    .leftJoin(companies, eq(companies.id, properties.companyId))
    .where(and(eq(properties.id, id), isNull(properties.deletedAt)));
  return r
    ? {
        ...r.p,
        ownerName: contactName({ firstName: r.first, lastName: r.last }),
        companyName: r.companyName,
      }
    : null;
}

const jobStats = {
  jobCount: sql<number>`(select count(*)::int from jobs j where j.property_id = "properties"."id" and j.deleted_at is null)`,
  openJobs: sql<number>`(select count(*)::int from jobs j where j.property_id = "properties"."id" and j.deleted_at is null and j.status not in ('complete', 'cancelled'))`,
  lastWork: sql<
    string | null
  >`(select max(coalesce(j.actual_end_date, j.start_date, j.created_at::date))::text from jobs j where j.property_id = "properties"."id" and j.deleted_at is null)`,
};

// A client's properties, or a company's, with how much work each has had.
export async function listProperties(
  tx: Tx,
  owner: { contactId?: string; companyId?: string },
) {
  return tx
    .select({
      id: properties.id,
      name: properties.name,
      address: properties.address,
      type: properties.type,
      neighborhood: properties.neighborhood,
      ...jobStats,
    })
    .from(properties)
    .where(
      and(
        isNull(properties.deletedAt),
        owner.contactId ? eq(properties.contactId, owner.contactId) : undefined,
        owner.companyId ? eq(properties.companyId, owner.companyId) : undefined,
      ),
    )
    .orderBy(asc(sql`${properties.address}->>'line1'`))
    .limit(1000);
}

// Picker for the job form. With a client, just their properties; otherwise
// every property with its owner's name.
export async function propertyOptions(tx: Tx, contactId?: string) {
  const rows = await tx
    .select({
      id: properties.id,
      name: properties.name,
      address: properties.address,
      contactId: properties.contactId,
      first: contacts.firstName,
      last: contacts.lastName,
    })
    .from(properties)
    .innerJoin(contacts, eq(contacts.id, properties.contactId))
    .where(and(isNull(properties.deletedAt), contactId ? eq(properties.contactId, contactId) : undefined))
    .orderBy(asc(contacts.lastName), asc(sql`${properties.address}->>'line1'`))
    .limit(5000);
  return rows.map((r) => ({
    id: r.id,
    contactId: r.contactId,
    label: contactId
      ? [propertyLabel(r), r.address.city].filter(Boolean).join(", ")
      : `${propertyLabel(r)} · ${contactName({ firstName: r.first, lastName: r.last })}`,
  }));
}

// The property a job belongs to: the one picked, or the client's property at
// the job's address, created on first use. Returns null when there is no address.
export async function resolveProperty(
  tx: Tx,
  ctx: TenantContext,
  contactId: string,
  picked: string | null,
  address: Address,
) {
  if (picked) {
    const [p] = await tx
      .select({ id: properties.id, address: properties.address })
      .from(properties)
      .where(and(eq(properties.id, picked), isNull(properties.deletedAt)));
    return p ?? null;
  }
  if (!address.line1?.trim()) return null;
  const mine = await tx
    .select({ id: properties.id, address: properties.address })
    .from(properties)
    .where(
      and(eq(properties.contactId, contactId), isNull(properties.deletedAt)),
    );
  const found = mine.find((p) => key(p.address) === key(address));
  if (found) return found;
  const [c] = await tx
    .select({ companyId: contacts.companyId })
    .from(contacts)
    .where(eq(contacts.id, contactId));
  const [row] = await tx
    .insert(properties)
    .values({
      organizationId: ctx.organizationId,
      contactId,
      companyId: c?.companyId ?? null,
      address,
    })
    .returning({ id: properties.id, address: properties.address });
  return row;
}

export const jobsAtProperty = (tx: Tx, propertyId: string) =>
  tx
    .select({
      id: jobs.id,
      name: jobs.name,
      jobNumber: jobs.jobNumber,
      type: jobs.type,
      status: jobs.status,
      stageName: pipelineStages.name,
      contractValue: jobs.contractValue,
      actualEndDate: jobs.actualEndDate,
      createdAt: jobs.createdAt,
    })
    .from(jobs)
    .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
    .where(and(eq(jobs.propertyId, propertyId), isNull(jobs.deletedAt)))
    .orderBy(desc(jobs.createdAt));
