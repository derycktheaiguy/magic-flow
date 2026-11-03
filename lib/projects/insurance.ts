import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { adjusters, companies, jobs } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";

// How a job is paid, and for insurance jobs the claim and the people behind it.
// Adjusters are their own records (never client contacts) and are shared across
// jobs, so fixing a desk adjuster's number fixes it on every claim they handle.

export const PAYMENT_METHODS = ["cash", "financed", "insurance"] as const;
export const SETTLEMENT_BASES = ["acv", "rcv"] as const;
export const ADJUSTER_ROLES = ["field", "desk", "supervisor"] as const;
export type AdjusterRole = (typeof ADJUSTER_ROLES)[number];

export const INSURANCE_LABELS: Record<string, string> = {
  cash: "Cash",
  financed: "Financed",
  insurance: "Insurance",
  acv: "ACV (actual cash value)",
  rcv: "RCV (replacement cost value)",
  field: "Field adjuster",
  desk: "Desk adjuster",
  supervisor: "Supervisor",
};

const ROLE_COLUMN = {
  field: "fieldAdjusterId",
  desk: "deskAdjusterId",
  supervisor: "supervisorAdjusterId",
} as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);
const blankOr = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.enum(values), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null));

const adjusterInput = z.object({
  id: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
  name: text(120),
  phone: text(40),
  phoneExt: text(12),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .refine((v) => !v || z.email().safeParse(v).success, "Check the email.")
    .transform((v) => v || null),
});

export const insuranceInput = z.object({
  paymentMethod: blankOr(PAYMENT_METHODS),
  carrierName: text(160),
  claimNumber: text(80),
  policyNumber: text(80),
  dateOfLoss: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date.")
    .transform((v) => v || null),
  deductible: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ?? "").replace(/[$,\s]/g, ""))
    .refine((v) => !v || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) < 1e12), "Enter a dollar amount, like 1000.")
    .transform((v) => v || null),
  settlementBasis: blankOr(SETTLEMENT_BASES),
  field: adjusterInput,
  desk: adjusterInput,
  supervisor: adjusterInput,
});
export type InsuranceInput = z.infer<typeof insuranceInput>;

// Reads the insurance fields out of a job form. Adjuster fields are named
// "adj.<role>.<field>".
export function insuranceFromForm(form: FormData) {
  const get = (k: string) => String(form.get(k) ?? "");
  const adj = (role: AdjusterRole) => ({
    id: get(`adj.${role}.id`),
    name: get(`adj.${role}.name`),
    phone: get(`adj.${role}.phone`),
    phoneExt: get(`adj.${role}.phoneExt`),
    email: get(`adj.${role}.email`),
  });
  return insuranceInput.safeParse({
    paymentMethod: get("paymentMethod"),
    carrierName: get("carrierName"),
    claimNumber: get("claimNumber"),
    policyNumber: get("policyNumber"),
    dateOfLoss: get("dateOfLoss"),
    deductible: get("deductible"),
    settlementBasis: get("settlementBasis"),
    field: adj("field"),
    desk: adj("desk"),
    supervisor: adj("supervisor"),
  });
}

// Zod paths like ["desk", "email"] map back to the form's field names.
export const insuranceFieldName = (path: PropertyKey[]) =>
  (ADJUSTER_ROLES as readonly PropertyKey[]).includes(path[0]) ? `adj.${String(path[0])}.${String(path[1])}` : String(path[0]);

// Finds the insurance carrier by name (any case), or adds it as a company.
export async function resolveCarrier(tx: Tx, ctx: TenantContext, name: string | null) {
  if (!name) return null;
  const [found] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.type, "insurance_carrier"), isNull(companies.deletedAt), sql`lower(${companies.name}) = lower(${name})`))
    .limit(1);
  if (found) return found.id;
  const [row] = await tx
    .insert(companies)
    .values({ organizationId: ctx.organizationId, name, type: "insurance_carrier" })
    .returning({ id: companies.id });
  return row.id;
}

// Saves one adjuster slot. A picked adjuster gets the edited details; a new
// name reuses a saved adjuster with that name (and carrier) or adds one.
// Blank name means nobody in that slot.
export async function saveAdjuster(tx: Tx, ctx: TenantContext, input: z.infer<typeof adjusterInput>, carrierId: string | null) {
  if (!input.name) return null;
  const details = { name: input.name, phone: input.phone, phoneExt: input.phoneExt, email: input.email };
  let id = input.id;
  if (id) {
    const [hit] = await tx.select({ id: adjusters.id }).from(adjusters).where(and(eq(adjusters.id, id), isNull(adjusters.deletedAt)));
    id = hit?.id ?? null;
  }
  if (!id) {
    const [hit] = await tx
      .select({ id: adjusters.id })
      .from(adjusters)
      .where(
        and(
          isNull(adjusters.deletedAt),
          sql`lower(${adjusters.name}) = lower(${input.name})`,
          carrierId ? sql`(${adjusters.carrierId} = ${carrierId} or ${adjusters.carrierId} is null)` : sql`true`,
        ),
      )
      .limit(1);
    id = hit?.id ?? null;
  }
  if (id) {
    await tx
      .update(adjusters)
      .set({ ...details, ...(carrierId ? { carrierId } : {}), updatedAt: new Date() })
      .where(eq(adjusters.id, id));
    return id;
  }
  const [row] = await tx
    .insert(adjusters)
    .values({ organizationId: ctx.organizationId, carrierId, ...details })
    .returning({ id: adjusters.id });
  return row.id;
}

// Writes the payment method and claim onto a job. Claim details stay on the job
// if it later switches to cash or financed, so nothing typed is lost.
export async function applyInsurance(tx: Tx, ctx: TenantContext, jobId: string, input: InsuranceInput) {
  const carrierId = await resolveCarrier(tx, ctx, input.carrierName);
  const ids = Object.fromEntries(
    await Promise.all(ADJUSTER_ROLES.map(async (r) => [ROLE_COLUMN[r], await saveAdjuster(tx, ctx, input[r], carrierId)] as const)),
  );
  await tx
    .update(jobs)
    .set({
      paymentMethod: input.paymentMethod,
      carrierId,
      claimNumber: input.claimNumber,
      policyNumber: input.policyNumber,
      dateOfLoss: input.dateOfLoss,
      deductible: input.deductible,
      settlementBasis: input.settlementBasis,
      ...ids,
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, jobId));
}

export type AdjusterRow = { id: string; name: string; phone: string | null; phoneExt: string | null; email: string | null; carrierName: string | null };

// The claim as the job page and form show it.
export async function claimFor(
  tx: Tx,
  job: { carrierId: string | null; fieldAdjusterId: string | null; deskAdjusterId: string | null; supervisorAdjusterId: string | null },
) {
  const wanted = [job.fieldAdjusterId, job.deskAdjusterId, job.supervisorAdjusterId].filter((v): v is string => !!v);
  const [carrier] = job.carrierId
    ? await tx.select({ id: companies.id, name: companies.name, phone: companies.phone }).from(companies).where(eq(companies.id, job.carrierId))
    : [];
  const rows = wanted.length
    ? await tx
        .select({ id: adjusters.id, name: adjusters.name, phone: adjusters.phone, phoneExt: adjusters.phoneExt, email: adjusters.email })
        .from(adjusters)
        .where(inArray(adjusters.id, wanted))
    : [];
  const by = new Map(rows.map((r) => [r.id, r]));
  const pick = (id: string | null) => (id ? (by.get(id) ?? null) : null);
  return {
    carrier: carrier ?? null,
    field: pick(job.fieldAdjusterId),
    desk: pick(job.deskAdjusterId),
    supervisor: pick(job.supervisorAdjusterId),
  };
}

// Saved carriers and adjusters for the job form's pickers.
export async function insuranceOptions(tx: Tx) {
  const [carriers, people] = await Promise.all([
    tx
      .select({ id: companies.id, name: companies.name })
      .from(companies)
      .where(and(eq(companies.type, "insurance_carrier"), isNull(companies.deletedAt)))
      .orderBy(asc(companies.name)),
    tx
      .select({ id: adjusters.id, name: adjusters.name, phone: adjusters.phone, phoneExt: adjusters.phoneExt, email: adjusters.email, carrierName: companies.name })
      .from(adjusters)
      .leftJoin(companies, eq(companies.id, adjusters.carrierId))
      .where(isNull(adjusters.deletedAt))
      .orderBy(asc(adjusters.name))
      .limit(1000),
  ]);
  return { carriers, adjusters: people as AdjusterRow[] };
}

export type Claim = Awaited<ReturnType<typeof claimFor>> & {
  jobId: string;
  jobNumber: number;
  jobName: string;
  claimNumber: string | null;
  policyNumber: string | null;
  dateOfLoss: string | null;
  deductible: string | null;
  settlementBasis: string | null;
};

// Every insurance claim on a client's jobs, newest first, for the client page.
export async function claimsForContact(tx: Tx, contactId: string): Promise<Claim[]> {
  const rows = await tx
    .select()
    .from(jobs)
    .where(and(eq(jobs.contactId, contactId), eq(jobs.paymentMethod, "insurance"), isNull(jobs.deletedAt)))
    .orderBy(sql`${jobs.createdAt} desc`);
  return Promise.all(rows.map(async (j) => ({ ...(await claimFor(tx, j)), ...claimFields(j) })));
}

export const claimFields = (j: typeof jobs.$inferSelect) => ({
  jobId: j.id,
  jobNumber: j.jobNumber,
  jobName: j.name,
  claimNumber: j.claimNumber,
  policyNumber: j.policyNumber,
  dateOfLoss: j.dateOfLoss,
  deductible: j.deductible,
  settlementBasis: j.settlementBasis,
});
