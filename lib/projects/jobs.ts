import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { contactPicker, ensureBoard, getDeal, markContactWon, stagesOf } from "@/lib/boards/deals";
import { addActivity } from "@/lib/crm/activities";
import { addressSchema, contactName, likePattern } from "@/lib/crm/shared";
import { contacts, jobPhases, jobs, pipelineStages, pipelines, profiles, properties } from "@/lib/db/schema";
import { propertyOptions, resolveProperty } from "@/lib/properties/properties";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { todayISO } from "@/lib/format";
import { insuranceOptions } from "@/lib/projects/insurance";

export const JOB_TYPES = [
  "roof",
  "insurance_roof",
  "siding",
  "gutters",
  "windows_doors",
  "painting",
  "deck",
  "fence",
  "concrete",
  "kitchen_bath",
  "flooring",
  "remodel",
  "new_build",
  "light_commercial",
  "other",
] as const;
export const JOB_STATUSES = ["planning", "scheduled", "in_progress", "on_hold", "complete", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_LABELS: Record<string, string> = {
  remodel: "Remodel",
  new_build: "New build",
  deck: "Deck",
  roof: "Roof",
  insurance_roof: "Insurance roof",
  light_commercial: "Light commercial",
  other: "Other",
  siding: "Siding",
  gutters: "Gutters",
  windows_doors: "Windows and doors",
  painting: "Painting",
  fence: "Fence",
  concrete: "Concrete",
  kitchen_bath: "Kitchen or bath",
  flooring: "Flooring",
  planning: "Planning",
  scheduled: "Scheduled",
  in_progress: "In progress",
  on_hold: "On hold",
  complete: "Complete",
  cancelled: "Cancelled",
  not_started: "Not started",
  done: "Done",
};
export const jobNo = (n: number) => `J-${n}`;

// Starter phases per job type. Owners edit them on each job.
export const PHASE_TEMPLATES: Record<string, string[]> = {
  roof: ["Tear-off", "Dry-in", "Shingles and flashing", "Cleanup and final inspection"],
  insurance_roof: ["Claim and approval", "Tear-off", "Dry-in", "Shingles and flashing", "Cleanup and final inspection", "Supplement and depreciation"],
  deck: ["Permit", "Footings", "Framing", "Decking and rails", "Final inspection"],
  remodel: ["Pre-construction", "Demo", "Rough-in", "Finishes", "Punch list"],
  new_build: ["Pre-construction", "Foundation", "Framing", "Dry-in", "Rough-in", "Finishes", "Closeout"],
  light_commercial: ["Pre-construction", "Rough-in", "Finishes", "Inspections", "Closeout"],
  siding: ["Tear-off", "Wrap and trim", "Siding install", "Cleanup and walkthrough"],
  gutters: ["Remove old gutters", "Install gutters and downspouts", "Walkthrough"],
  windows_doors: ["Measure and order", "Removal", "Install and trim", "Walkthrough"],
  painting: ["Prep and repairs", "Prime", "Paint", "Touch-up and walkthrough"],
  fence: ["Locate utilities", "Posts", "Panels and gates", "Walkthrough"],
  concrete: ["Permit", "Form and grade", "Pour and finish", "Cure and cleanup"],
  kitchen_bath: ["Design and order", "Demo", "Rough-in", "Cabinets and tile", "Fixtures and punch list"],
  flooring: ["Measure and order", "Remove old floor", "Install", "Trim and walkthrough"],
  other: ["Prep", "Work", "Punch list"],
};

const money = z
  .string()
  .trim()
  .transform((v) => v.replace(/[$,\s]/g, ""))
  .refine((v) => !v || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) < 1e12), "Enter a dollar amount, like 12500.")
  .transform((v) => v || null);
const day = z
  .string()
  .trim()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date.")
  .transform((v) => v || null);

export const jobInput = z.object({
  name: z.string().trim().min(1, "Name the job, like the address or scope.").max(200),
  contactId: z.uuid("Pick a client."),
  type: z.enum(JOB_TYPES),
  status: z.enum(JOB_STATUSES),
  ownerId: z
    .string()
    .trim()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
  contractValue: money,
  budget: money,
  startDate: day,
  targetEndDate: day,
  description: z
    .string()
    .trim()
    .max(5000)
    .optional()
    .transform((v) => v || null),
  siteAddress: addressSchema,
  // Empty means: use the client's property at the site address, creating it if new.
  propertyId: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
  // Saved on the property, so marketing lists can pull every client in a neighborhood.
  neighborhood: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || null),
});
export type JobInput = z.infer<typeof jobInput>;

// A typed neighborhood lands on the job's property (where marketing looks for it).
async function setNeighborhood(tx: Tx, propertyId: string | undefined, neighborhood: string | null) {
  if (!propertyId || !neighborhood) return;
  await tx.update(properties).set({ neighborhood, updatedAt: new Date() }).where(eq(properties.id, propertyId));
}

async function nextJobNumber(tx: Tx) {
  const [r] = await tx.select({ n: sql<number>`coalesce(max(${jobs.jobNumber}), 1000)::int + 1` }).from(jobs);
  return r.n;
}

export async function createJob(tx: Tx, ctx: TenantContext, { neighborhood, ...input }: JobInput, opts: { opportunityId?: string; phases?: boolean } = {}) {
  const [contact] = await tx
    .select({ companyId: contacts.companyId })
    .from(contacts)
    .where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt)));
  if (!contact) return null;
  const property = await resolveProperty(tx, ctx, input.contactId, input.propertyId, input.siteAddress);
  if (input.propertyId && !property) return null;
  // A picked property's address wins; otherwise the typed address (which made or found the property).
  const siteAddress = input.propertyId && property ? property.address : Object.keys(input.siteAddress).length ? input.siteAddress : (property?.address ?? {});
  await setNeighborhood(tx, property?.id, neighborhood);
  const pipelineId = await ensureBoard(tx, ctx, "production");
  const [first] = await stagesOf(tx, pipelineId);
  // Serializes numbering inside this organization so two new jobs never share a number.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"jobs:" + ctx.organizationId}))`);
  const [row] = await tx
    .insert(jobs)
    .values({
      ...input,
      siteAddress,
      propertyId: property?.id ?? null,
      organizationId: ctx.organizationId,
      companyId: contact.companyId,
      opportunityId: opts.opportunityId ?? null,
      jobNumber: await nextJobNumber(tx),
      pipelineId,
      stageId: first.id,
      ownerId: input.ownerId ?? ctx.profileId,
    })
    .returning({ id: jobs.id, jobNumber: jobs.jobNumber });
  if (opts.phases !== false) {
    const names = PHASE_TEMPLATES[input.type] ?? PHASE_TEMPLATES.other;
    await tx.insert(jobPhases).values(names.map((name, position) => ({ organizationId: ctx.organizationId, jobId: row.id, name, position })));
  }
  await addActivity(tx, ctx, { type: "contact", id: input.contactId }, { type: "system", body: `New job ${jobNo(row.jobNumber)}: ${input.name}`, metadata: { jobId: row.id } });
  // Work booked means they bought.
  if (input.status !== "cancelled") await markContactWon(tx, ctx, input.contactId);
  await audit(tx, ctx, "job.create", { type: "job", id: row.id });
  return row.id;
}

// Turns a won deal into a job, once. Returns the existing job if there is one.
export async function createJobFromDeal(tx: Tx, ctx: TenantContext, dealId: string, type: (typeof JOB_TYPES)[number] = "other") {
  const deal = await getDeal(tx, dealId);
  if (!deal) return null;
  const [existing] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.opportunityId, dealId), isNull(jobs.deletedAt)));
  if (existing) return existing.id;
  const [c] = await tx.select({ address: contacts.address }).from(contacts).where(eq(contacts.id, deal.contactId));
  const id = await createJob(
    tx,
    ctx,
    {
      name: deal.title,
      contactId: deal.contactId,
      type,
      status: "planning",
      ownerId: deal.ownerId,
      contractValue: deal.value,
      budget: null,
      startDate: null,
      targetEndDate: null,
      description: null,
      siteAddress: c?.address ?? {},
      propertyId: null,
      neighborhood: null,
    },
    { opportunityId: dealId },
  );
  if (id) await addActivity(tx, ctx, { type: "opportunity", id: dealId }, { type: "system", body: "Turned into a job", metadata: { jobId: id } });
  return id;
}

const cardFields = {
  id: jobs.id,
  name: jobs.name,
  jobNumber: jobs.jobNumber,
  stageId: jobs.stageId,
  status: jobs.status,
  type: jobs.type,
  contractValue: jobs.contractValue,
  siteAddress: jobs.siteAddress,
  startDate: jobs.startDate,
  targetEndDate: jobs.targetEndDate,
  stageEnteredAt: jobs.stageEnteredAt,
  contactId: jobs.contactId,
  contactFirst: contacts.firstName,
  contactLast: contacts.lastName,
  ownerName: profiles.fullName,
  stageName: pipelineStages.name,
};

const shape = <T extends { contactFirst: string; contactLast: string | null }>({ contactFirst, contactLast, ...r }: T) => ({
  ...r,
  contactName: contactName({ firstName: contactFirst, lastName: contactLast }),
});

export type JobFilter = { q?: string; status?: JobStatus | "active"; limit?: number; offset?: number };

export async function listJobs(tx: Tx, f: JobFilter = {}) {
  const where: (SQL | undefined)[] = [isNull(jobs.deletedAt)];
  if (f.q) {
    const p = likePattern(f.q);
    const n = f.q.replace(/^j-?/i, "");
    where.push(
      or(
        ilike(jobs.name, p),
        ilike(sql`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`, p),
        ilike(sql`${jobs.siteAddress}->>'line1'`, p),
        ilike(sql`${jobs.siteAddress}->>'city'`, p),
        /^\d+$/.test(n) ? eq(jobs.jobNumber, Number(n)) : undefined,
      ),
    );
  }
  if (f.status === "active") where.push(sql`${jobs.status} not in ('complete', 'cancelled')`);
  else if (f.status) where.push(eq(jobs.status, f.status));
  const rows = await tx
    .select(cardFields)
    .from(jobs)
    .innerJoin(contacts, eq(contacts.id, jobs.contactId))
    .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
    .leftJoin(profiles, eq(profiles.id, jobs.ownerId))
    .where(and(...where))
    .orderBy(desc(jobs.updatedAt))
    .limit(f.limit ?? 50)
    .offset(f.offset ?? 0);
  return rows.map(shape);
}

export async function jobBoardCards(tx: Tx, pipelineId: string) {
  const rows = await tx
    .select(cardFields)
    .from(jobs)
    .innerJoin(contacts, eq(contacts.id, jobs.contactId))
    .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
    .leftJoin(profiles, eq(profiles.id, jobs.ownerId))
    .where(and(eq(jobs.pipelineId, pipelineId), isNull(jobs.deletedAt)))
    .orderBy(desc(jobs.stageEnteredAt))
    .limit(2000);
  return rows.map(shape);
}

export async function getJob(tx: Tx, id: string) {
  const [row] = await tx
    .select({ job: jobs, stageName: pipelineStages.name, pipelineName: pipelines.name, contactFirst: contacts.firstName, contactLast: contacts.lastName, contactPhone: contacts.phone, ownerName: profiles.fullName, neighborhood: properties.neighborhood })
    .from(jobs)
    .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
    .innerJoin(pipelines, eq(pipelines.id, jobs.pipelineId))
    .innerJoin(contacts, eq(contacts.id, jobs.contactId))
    .leftJoin(profiles, eq(profiles.id, jobs.ownerId))
    .leftJoin(properties, eq(properties.id, jobs.propertyId))
    .where(and(eq(jobs.id, id), isNull(jobs.deletedAt)));
  if (!row) return null;
  return {
    ...row.job,
    stageName: row.stageName,
    pipelineName: row.pipelineName,
    contactName: contactName({ firstName: row.contactFirst, lastName: row.contactLast }),
    contactPhone: row.contactPhone,
    ownerName: row.ownerName,
    neighborhood: row.neighborhood,
  };
}

const today = () => todayISO();

// Moves a job across its production board. Reaching the final stage completes
// the job; leaving it reopens the job.
export async function moveJob(tx: Tx, ctx: TenantContext, id: string, stageId: string) {
  const before = await getJob(tx, id);
  if (!before) return { ok: false as const, error: "This job was removed." };
  if (before.stageId === stageId) return { ok: true as const };
  const [stage] = await tx
    .select()
    .from(pipelineStages)
    .where(and(eq(pipelineStages.id, stageId), eq(pipelineStages.pipelineId, before.pipelineId)));
  if (!stage) return { ok: false as const, error: "That stage is not on this board." };
  const done = stage.isWon;
  const status: JobStatus = done ? "complete" : stage.isLost ? "cancelled" : before.status === "complete" || before.status === "cancelled" ? "in_progress" : before.status;
  await tx
    .update(jobs)
    .set({ stageId, status, stageEnteredAt: new Date(), actualEndDate: done ? (before.actualEndDate ?? today()) : null, updatedAt: new Date() })
    .where(eq(jobs.id, id));
  const body = `${before.stageName} → ${stage.name}`;
  await addActivity(tx, ctx, { type: "job", id }, { type: "status_change", body, metadata: { field: "stage", from: before.stageId, to: stageId } });
  await audit(tx, ctx, "job.move", { type: "job", id }, { from: before.stageName, to: stage.name });
  return { ok: true as const };
}

export async function updateJob(tx: Tx, ctx: TenantContext, id: string, { neighborhood, ...input }: JobInput) {
  const before = await getJob(tx, id);
  if (!before) return false;
  const [contact] = await tx.select({ companyId: contacts.companyId }).from(contacts).where(eq(contacts.id, input.contactId));
  const property = await resolveProperty(tx, ctx, input.contactId, input.propertyId, input.siteAddress);
  if (input.propertyId && !property) return false;
  await setNeighborhood(tx, property?.id, neighborhood);
  await tx
    .update(jobs)
    .set({ ...input, propertyId: property?.id ?? null, siteAddress: input.propertyId && property ? property.address : Object.keys(input.siteAddress).length ? input.siteAddress : (property?.address ?? {}), companyId: contact?.companyId ?? null, actualEndDate: input.status === "complete" ? (before.actualEndDate ?? today()) : before.actualEndDate, updatedAt: new Date() })
    .where(eq(jobs.id, id));
  if (before.status !== input.status)
    await addActivity(tx, ctx, { type: "job", id }, {
      type: "status_change",
      body: `${JOB_LABELS[before.status]} → ${JOB_LABELS[input.status]}`,
      metadata: { field: "status", from: before.status, to: input.status },
    });
  await audit(tx, ctx, "job.update", { type: "job", id });
  return true;
}

export async function trashJob(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(jobs)
    .set({ deletedAt: new Date() })
    .where(and(eq(jobs.id, id), isNull(jobs.deletedAt)))
    .returning({ name: jobs.name });
  if (rows.length) await audit(tx, ctx, "job.trash", { type: "job", id }, { name: rows[0].name });
  return rows.length > 0;
}

export const jobsForContact = (tx: Tx, contactId: string) =>
  tx
    .select({ id: jobs.id, name: jobs.name, jobNumber: jobs.jobNumber, status: jobs.status, stageName: pipelineStages.name, contractValue: jobs.contractValue })
    .from(jobs)
    .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
    .where(and(eq(jobs.contactId, contactId), isNull(jobs.deletedAt)))
    .orderBy(desc(jobs.createdAt));

export const jobForDeal = async (tx: Tx, dealId: string) =>
  (await tx.select({ id: jobs.id, jobNumber: jobs.jobNumber }).from(jobs).where(and(eq(jobs.opportunityId, dealId), isNull(jobs.deletedAt))))[0] ?? null;

// Phases ---------------------------------------------------------------------

export const phasesOf = (tx: Tx, jobId: string) => tx.select().from(jobPhases).where(eq(jobPhases.jobId, jobId)).orderBy(asc(jobPhases.position));

export async function addPhase(tx: Tx, ctx: TenantContext, jobId: string, name: string) {
  if (!(await getJob(tx, jobId))) return null;
  const [r] = await tx.select({ n: sql<number>`coalesce(max(${jobPhases.position}), -1)::int + 1` }).from(jobPhases).where(eq(jobPhases.jobId, jobId));
  const [row] = await tx.insert(jobPhases).values({ organizationId: ctx.organizationId, jobId, name, position: r.n }).returning({ id: jobPhases.id });
  return row.id;
}

export async function setPhaseStatus(tx: Tx, ctx: TenantContext, id: string, status: "not_started" | "in_progress" | "done") {
  const rows = await tx
    .update(jobPhases)
    .set({
      status,
      startDate: status === "not_started" ? undefined : sql`coalesce(${jobPhases.startDate}, ${today()}::date)`,
      endDate: status === "done" ? sql`coalesce(${jobPhases.endDate}, ${today()}::date)` : null,
      updatedAt: new Date(),
    })
    .where(eq(jobPhases.id, id))
    .returning({ jobId: jobPhases.jobId, name: jobPhases.name });
  if (!rows.length) return null;
  if (status === "done") await addActivity(tx, ctx, { type: "job", id: rows[0].jobId }, { type: "system", body: `Phase done: ${rows[0].name}` });
  return rows[0].jobId;
}

export async function removePhase(tx: Tx, id: string) {
  const rows = await tx.delete(jobPhases).where(eq(jobPhases.id, id)).returning({ jobId: jobPhases.jobId });
  return rows[0]?.jobId ?? null;
}

export async function jobFormOptions(tx: Tx, contactId?: string) {
  const [contactList, people, hoods, insurance] = await Promise.all([
    contactPicker(tx),
    tx.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles).where(eq(profiles.isActive, true)).orderBy(asc(profiles.fullName)),
    // Neighborhoods already in use, offered as suggestions so one place is never spelled two ways.
    tx
      .selectDistinct({ n: properties.neighborhood })
      .from(properties)
      .where(and(isNull(properties.deletedAt), sql`coalesce(trim(${properties.neighborhood}), '') <> ''`))
      .orderBy(properties.neighborhood)
      .limit(500),
    insuranceOptions(tx),
  ]);
  return {
    contacts: contactList,
    people,
    properties: await propertyOptions(tx, contactId),
    types: JOB_TYPES,
    statuses: JOB_STATUSES,
    labels: JOB_LABELS,
    neighborhoods: hoods.map((h) => h.n as string),
    ...insurance,
  };
}
