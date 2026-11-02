import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { addActivity } from "@/lib/crm/activities";
import { contactName, label } from "@/lib/crm/shared";
import { contacts, opportunities, pipelineStages, pipelines, profiles } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";

// Stages a new install starts with. Owners rename and reorder them in Settings.
export const DEFAULT_SALES_STAGES = [
  { name: "New lead", probabilityDefault: "10" },
  { name: "Contacted", probabilityDefault: "20" },
  { name: "Inspection set", probabilityDefault: "40" },
  { name: "Estimate sent", probabilityDefault: "60" },
  { name: "Negotiating", probabilityDefault: "80" },
  { name: "Won", probabilityDefault: "100", isWon: true },
  { name: "Lost", probabilityDefault: "0", isLost: true },
];

// Stages a production board starts with. Jobs move left to right.
export const DEFAULT_PRODUCTION_STAGES = [
  { name: "Ready to schedule", probabilityDefault: "0" },
  { name: "Permits and materials", probabilityDefault: "0" },
  { name: "Scheduled", probabilityDefault: "0" },
  { name: "In progress", probabilityDefault: "0" },
  { name: "Punch list", probabilityDefault: "0" },
  { name: "Complete", probabilityDefault: "0", isWon: true },
];

// Creates the default board of a kind the first time anyone needs it.
export async function ensureBoard(tx: Tx, ctx: TenantContext, kind: "sales" | "production") {
  const [existing] = await tx
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(and(eq(pipelines.kind, kind), isNull(pipelines.archivedAt)))
    .orderBy(desc(pipelines.isDefault), asc(pipelines.position))
    .limit(1);
  if (existing) return existing.id;
  const [p] = await tx
    .insert(pipelines)
    .values({ organizationId: ctx.organizationId, name: kind === "sales" ? "Sales" : "Production", kind, isDefault: true, position: kind === "sales" ? 0 : 1 })
    .returning({ id: pipelines.id });
  const stages = kind === "sales" ? DEFAULT_SALES_STAGES : DEFAULT_PRODUCTION_STAGES;
  await tx.insert(pipelineStages).values(stages.map((s, i) => ({ ...s, organizationId: ctx.organizationId, pipelineId: p.id, position: i })));
  await audit(tx, ctx, "pipeline.create", { type: "pipeline", id: p.id }, { default: true, kind });
  return p.id;
}

export const ensureSalesBoard = (tx: Tx, ctx: TenantContext) => ensureBoard(tx, ctx, "sales");

export const listBoards = (tx: Tx) =>
  tx
    .select({ id: pipelines.id, name: pipelines.name, kind: pipelines.kind })
    .from(pipelines)
    .where(isNull(pipelines.archivedAt))
    .orderBy(asc(pipelines.kind), asc(pipelines.position), asc(pipelines.name));

export const stagesOf = (tx: Tx, pipelineId: string) =>
  tx.select().from(pipelineStages).where(eq(pipelineStages.pipelineId, pipelineId)).orderBy(asc(pipelineStages.position));

// One board: its stages and the cards in each, newest arrivals first.
export async function getBoard(tx: Tx, pipelineId: string) {
  const [pipeline] = await tx.select().from(pipelines).where(and(eq(pipelines.id, pipelineId), isNull(pipelines.archivedAt)));
  if (!pipeline) return null;
  const [stages, cards] = await Promise.all([
    stagesOf(tx, pipelineId),
    tx
      .select({
        id: opportunities.id,
        stageId: opportunities.stageId,
        title: opportunities.title,
        value: opportunities.value,
        probability: opportunities.probability,
        status: opportunities.status,
        stageEnteredAt: opportunities.stageEnteredAt,
        expectedCloseDate: opportunities.expectedCloseDate,
        contactId: opportunities.contactId,
        contactFirst: contacts.firstName,
        contactLast: contacts.lastName,
        contactPhone: contacts.phone,
        ownerName: profiles.fullName,
      })
      .from(opportunities)
      .innerJoin(contacts, eq(contacts.id, opportunities.contactId))
      .leftJoin(profiles, eq(profiles.id, opportunities.ownerId))
      .where(and(eq(opportunities.pipelineId, pipelineId), isNull(opportunities.deletedAt)))
      .orderBy(desc(opportunities.stageEnteredAt))
      .limit(2000),
  ]);
  return { pipeline, stages, cards: cards.map(({ contactFirst, contactLast, ...c }) => ({ ...c, contactName: contactName({ firstName: contactFirst, lastName: contactLast }) })) };
}

// Open value and weighted forecast (value × win chance) for a set of cards.
export function forecast(cards: { value: string | null; probability: string | null; status: string }[]) {
  let open = 0;
  let weighted = 0;
  let won = 0;
  for (const c of cards) {
    const v = Number(c.value ?? 0);
    if (c.status === "won") won += v;
    else if (c.status === "open") {
      open += v;
      weighted += (v * Number(c.probability ?? 0)) / 100;
    }
  }
  return { open, weighted: Math.round(weighted * 100) / 100, won };
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);
const id = z.uuid("Pick from the list.");

export const dealInput = z.object({
  title: z.string().trim().min(1, "Give the deal a name, like the job or address.").max(200),
  contactId: id,
  pipelineId: id,
  stageId: id,
  ownerId: z
    .string()
    .trim()
    .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
    .transform((v) => v || null),
  value: z
    .string()
    .trim()
    .transform((v) => v.replace(/[$,\s]/g, ""))
    .refine((v) => !v || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) < 1e12), "Enter a dollar amount, like 12500.")
    .transform((v) => v || null),
  probability: z
    .string()
    .trim()
    .refine((v) => !v || (/^\d+(\.\d+)?$/.test(v) && Number(v) <= 100), "Enter 0 to 100.")
    .transform((v) => v || null),
  expectedCloseDate: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date.")
    .transform((v) => v || null),
  lostReason: optional(500),
});
export type DealInput = z.infer<typeof dealInput>;

async function stageRow(tx: Tx, pipelineId: string, stageId: string) {
  const [s] = await tx
    .select()
    .from(pipelineStages)
    .where(and(eq(pipelineStages.id, stageId), eq(pipelineStages.pipelineId, pipelineId)));
  return s ?? null;
}

const statusOf = (s: { isWon: boolean; isLost: boolean }) => (s.isWon ? "won" : s.isLost ? "lost" : "open") as "won" | "lost" | "open";

// A won deal (or a new job) turns a lead into a customer, so the contact list stays true.
export async function markContactWon(tx: Tx, ctx: TenantContext, contactId: string) {
  const [c] = await tx.select({ stage: contacts.lifecycleStage, type: contacts.type }).from(contacts).where(eq(contacts.id, contactId));
  if (!c || c.stage === "won") return;
  await tx
    .update(contacts)
    .set({ lifecycleStage: "won", type: c.type === "lead" ? "customer" : c.type, updatedAt: new Date() })
    .where(eq(contacts.id, contactId));
  await addActivity(tx, ctx, { type: "contact", id: contactId }, {
    type: "status_change",
    body: `${label(c.stage)} → Won`,
    metadata: { field: "lifecycle_stage", from: c.stage, to: "won", reason: "deal_won" },
  });
}

export async function createDeal(tx: Tx, ctx: TenantContext, input: DealInput, customFields: Record<string, unknown> = {}) {
  const stage = await stageRow(tx, input.pipelineId, input.stageId);
  if (!stage) return null;
  const [contact] = await tx.select({ companyId: contacts.companyId }).from(contacts).where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt)));
  if (!contact) return null;
  const status = statusOf(stage);
  const [row] = await tx
    .insert(opportunities)
    .values({
      ...input,
      organizationId: ctx.organizationId,
      companyId: contact.companyId,
      ownerId: input.ownerId ?? ctx.profileId,
      probability: input.probability ?? stage.probabilityDefault,
      status,
      closedAt: status === "open" ? null : new Date(),
      customFields,
    })
    .returning({ id: opportunities.id });
  await addActivity(tx, ctx, { type: "contact", id: input.contactId }, { type: "system", body: `New deal: ${input.title} (${stage.name})`, metadata: { opportunityId: row.id } });
  if (status === "won") await markContactWon(tx, ctx, input.contactId);
  await audit(tx, ctx, "opportunity.create", { type: "opportunity", id: row.id });
  return row.id;
}

export async function getDeal(tx: Tx, id: string) {
  const [row] = await tx
    .select({ deal: opportunities, stageName: pipelineStages.name, pipelineName: pipelines.name, contactFirst: contacts.firstName, contactLast: contacts.lastName, ownerName: profiles.fullName })
    .from(opportunities)
    .innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
    .innerJoin(pipelines, eq(pipelines.id, opportunities.pipelineId))
    .innerJoin(contacts, eq(contacts.id, opportunities.contactId))
    .leftJoin(profiles, eq(profiles.id, opportunities.ownerId))
    .where(and(eq(opportunities.id, id), isNull(opportunities.deletedAt)));
  if (!row) return null;
  return {
    ...row.deal,
    stageName: row.stageName,
    pipelineName: row.pipelineName,
    contactName: contactName({ firstName: row.contactFirst, lastName: row.contactLast }),
    ownerName: row.ownerName,
  };
}

// Moves a card to another stage on the same board. Records the move on the
// deal and the contact timelines, resets days-in-stage, and sets won or lost.
export async function moveDeal(tx: Tx, ctx: TenantContext, id: string, stageId: string, opts: { lostReason?: string | null } = {}) {
  const before = await getDeal(tx, id);
  if (!before) return { ok: false as const, error: "This deal was removed." };
  if (before.stageId === stageId) return { ok: true as const };
  const stage = await stageRow(tx, before.pipelineId, stageId);
  if (!stage) return { ok: false as const, error: "That stage is not on this board." };
  const status = statusOf(stage);
  const now = new Date();
  await tx
    .update(opportunities)
    .set({
      stageId,
      status,
      // Win chance follows the stage unless someone set it by hand on an open deal.
      probability: stage.probabilityDefault,
      stageEnteredAt: now,
      closedAt: status === "open" ? null : (before.closedAt ?? now),
      lostReason: status === "lost" ? (opts.lostReason ?? before.lostReason) : null,
      updatedAt: now,
    })
    .where(eq(opportunities.id, id));
  const body = `${before.stageName} → ${stage.name}`;
  const metadata = { field: "stage", from: before.stageId, to: stageId, opportunityId: id };
  await addActivity(tx, ctx, { type: "opportunity", id }, { type: "status_change", body, metadata });
  await addActivity(tx, ctx, { type: "contact", id: before.contactId }, { type: "status_change", body: `${before.title}: ${body}`, metadata });
  if (status === "won") await markContactWon(tx, ctx, before.contactId);
  await audit(tx, ctx, "opportunity.move", { type: "opportunity", id }, { from: before.stageName, to: stage.name });
  return { ok: true as const };
}

export async function updateDeal(tx: Tx, ctx: TenantContext, id: string, input: DealInput, customFields: Record<string, unknown> = {}) {
  const before = await getDeal(tx, id);
  if (!before) return false;
  const { stageId, pipelineId, ...fields } = input;
  if (pipelineId !== before.pipelineId) return false;
  const [contact] = await tx.select({ companyId: contacts.companyId }).from(contacts).where(eq(contacts.id, input.contactId));
  await tx
    .update(opportunities)
    .set({ ...fields, companyId: contact?.companyId ?? null, probability: fields.probability ?? before.probability, customFields, updatedAt: new Date() })
    .where(eq(opportunities.id, id));
  if (stageId !== before.stageId) {
    const moved = await moveDeal(tx, ctx, id, stageId, { lostReason: fields.lostReason });
    if (!moved.ok) return false;
    // A hand-set win chance on the form wins over the stage default.
    if (fields.probability) await tx.update(opportunities).set({ probability: fields.probability }).where(eq(opportunities.id, id));
  }
  await audit(tx, ctx, "opportunity.update", { type: "opportunity", id });
  return true;
}

export async function trashDeal(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(opportunities)
    .set({ deletedAt: new Date() })
    .where(and(eq(opportunities.id, id), isNull(opportunities.deletedAt)))
    .returning({ title: opportunities.title });
  if (rows.length) await audit(tx, ctx, "opportunity.trash", { type: "opportunity", id }, { title: rows[0].title });
  return rows.length > 0;
}

export const dealsForContact = (tx: Tx, contactId: string) =>
  tx
    .select({ id: opportunities.id, title: opportunities.title, value: opportunities.value, status: opportunities.status, stageName: pipelineStages.name })
    .from(opportunities)
    .innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
    .where(and(eq(opportunities.contactId, contactId), isNull(opportunities.deletedAt)))
    .orderBy(desc(opportunities.updatedAt));

export const money = (v: number | string | null | undefined) =>
  v == null || v === "" ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(v));

export const daysSince = (d: Date | string, now = Date.now()) => Math.max(0, Math.floor((now - new Date(d).getTime()) / 864e5));

export const contactPicker = (tx: Tx) =>
  tx
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName })
    .from(contacts)
    .where(isNull(contacts.deletedAt))
    .orderBy(asc(contacts.firstName), asc(contacts.lastName))
    .limit(1000)
    .then((rows) => rows.map((r) => ({ id: r.id, name: contactName(r) })));


// Choices for the deal form on one board.
export async function dealFormOptions(tx: Tx, pipelineId: string) {
  const [contactList, stages, people] = await Promise.all([
    contactPicker(tx),
    stagesOf(tx, pipelineId),
    tx.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles).where(eq(profiles.isActive, true)).orderBy(asc(profiles.fullName)),
  ]);
  return { contacts: contactList, stages: stages.map((s) => ({ id: s.id, name: s.name, probabilityDefault: s.probabilityDefault })), people };
}
