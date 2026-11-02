import { and, asc, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import {
  CONTACT_SOURCES,
  CONTACT_TYPES,
  contactName,
  label,
  LIFECYCLE_STAGES,
} from "@/lib/crm/shared";
import { toCsv } from "@/lib/data/csv";
import { audiences, contacts, type AudienceFilters } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { JOB_LABELS, JOB_TYPES } from "@/lib/projects/jobs";
import { PROPERTY_TYPES } from "@/lib/properties/properties";

export const CHANNELS = [
  { key: "any", label: "Everyone who matches" },
  { key: "email", label: "Has an email and has not unsubscribed" },
  { key: "sms", label: "Agreed to texts" },
  { key: "mail", label: "Has a mailing address (flyers, postcards)" },
] as const;

const list = <T extends readonly [string, ...string[]]>(values: T) =>
  z.array(z.enum(values)).max(50).optional();
const words = z.array(z.string().trim().min(1).max(80)).max(100).optional();
const months = z.number().int().min(0).max(600).optional();

export const audienceFiltersSchema = z.object({
  types: list(CONTACT_TYPES),
  stages: list(LIFECYCLE_STAGES),
  sources: list(CONTACT_SOURCES),
  tagsAny: words,
  jobTypesDone: list(JOB_TYPES),
  jobTypesNotDone: list(JOB_TYPES),
  lastJobMonthsMin: months,
  lastJobMonthsMax: months,
  cities: words,
  zips: words,
  neighborhoods: words,
  propertyTypes: list(PROPERTY_TYPES),
  channel: z.enum(["any", "email", "sms", "mail"]).optional(),
  includeWatch: z.boolean().optional(),
});

const lowerList = (v: string[]) =>
  sql.join(
    v.map((x) => sql`${x.toLowerCase()}`),
    sql`, `,
  );
const inList = (col: SQL, v: string[]) =>
  sql`${col} in (${sql.join(
    v.map((x) => sql`${x}`),
    sql`, `,
  )})`;

// Spelled out: drizzle drops table names on columns inside select fields,
// which would make these subqueries compare the job's own id.
const CONTACT_ID = sql.raw(`"contacts"."id"`);

// The last date a client's job finished.
const lastJobDone = sql`(select max(coalesce(j.actual_end_date, j.updated_at::date)) from jobs j where j.contact_id = ${CONTACT_ID} and j.status = 'complete' and j.deleted_at is null)`;

// Who is in an audience. Clients marked "do not serve" are never included,
// and "watch" clients only when asked; channel rules drop people who
// unsubscribed or never agreed to texts.
export function audienceWhere(
  f: AudienceFilters,
  opts: { exclusions?: boolean } = {},
) {
  const w: SQL[] = [isNull(contacts.deletedAt)];
  if (opts.exclusions !== false) {
    w.push(
      f.includeWatch
        ? sql`${contacts.standing} <> 'do_not_service'`
        : sql`${contacts.standing} = 'good'`,
    );
    if (f.channel === "email")
      w.push(
        sql`${contacts.email} is not null and ${contacts.emailConsent} <> 'unsubscribed'`,
      );
    if (f.channel === "sms")
      w.push(
        sql`${contacts.phone} is not null and ${contacts.smsConsent} = 'consented'`,
      );
    if (f.channel === "mail")
      w.push(
        sql`coalesce(${contacts.address}->>'line1', '') <> '' and coalesce(${contacts.address}->>'city', ${contacts.address}->>'zip', '') <> ''`,
      );
  }
  if (f.types?.length) w.push(inList(sql`${contacts.type}::text`, f.types));
  if (f.stages?.length)
    w.push(inList(sql`${contacts.lifecycleStage}::text`, f.stages));
  if (f.sources?.length)
    w.push(inList(sql`${contacts.source}::text`, f.sources));
  if (f.tagsAny?.length)
    w.push(
      sql`exists (select 1 from taggables tg join tags t on t.id = tg.tag_id where tg.subject_type = 'contact' and tg.subject_id = ${contacts.id} and lower(t.name) in (${lowerList(f.tagsAny)}))`,
    );
  if (f.jobTypesDone?.length)
    w.push(
      sql`exists (select 1 from jobs j where j.contact_id = ${contacts.id} and j.status = 'complete' and j.deleted_at is null and ${inList(sql`j.type::text`, f.jobTypesDone)})`,
    );
  if (f.jobTypesNotDone?.length)
    w.push(
      sql`not exists (select 1 from jobs j where j.contact_id = ${contacts.id} and j.status <> 'cancelled' and j.deleted_at is null and ${inList(sql`j.type::text`, f.jobTypesNotDone)})`,
    );
  if (f.lastJobMonthsMin != null)
    w.push(
      sql`${lastJobDone} <= (current_date - make_interval(months => ${f.lastJobMonthsMin}))`,
    );
  if (f.lastJobMonthsMax != null)
    w.push(
      sql`${lastJobDone} >= (current_date - make_interval(months => ${f.lastJobMonthsMax}))`,
    );
  // Place filters match where the client lives or any property they own.
  const place = (onContact: SQL, onProperty: SQL) =>
    sql`(${onContact} or exists (select 1 from properties p where p.contact_id = ${contacts.id} and p.deleted_at is null and ${onProperty}))`;
  if (f.cities?.length) w.push(place(sql`lower(${contacts.address}->>'city') in (${lowerList(f.cities)})`, sql`lower(p.address->>'city') in (${lowerList(f.cities)})`));
  if (f.zips?.length) {
    const zips = sql.join(f.zips.map((z) => sql`${z.slice(0, 5)}`), sql`, `);
    w.push(place(sql`left(${contacts.address}->>'zip', 5) in (${zips})`, sql`left(p.address->>'zip', 5) in (${zips})`));
  }
  if (f.neighborhoods?.length)
    w.push(sql`exists (select 1 from properties p where p.contact_id = ${contacts.id} and p.deleted_at is null and lower(p.neighborhood) in (${lowerList(f.neighborhoods)}))`);
  if (f.propertyTypes?.length)
    w.push(sql`exists (select 1 from properties p where p.contact_id = ${contacts.id} and p.deleted_at is null and ${inList(sql`p.type::text`, f.propertyTypes)})`);
  return and(...w)!;
}

export async function previewAudience(tx: Tx, f: AudienceFilters, limit = 25) {
  const [inside, before, dns, watch, unsub] = await Promise.all([
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(audienceWhere(f)),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(audienceWhere(f, { exclusions: false })),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(
        and(
          audienceWhere(f, { exclusions: false }),
          sql`${contacts.standing} = 'do_not_service'`,
        ),
      ),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(
        and(
          audienceWhere(f, { exclusions: false }),
          sql`${contacts.standing} = 'watch'`,
        ),
      ),
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(
        and(
          audienceWhere(f, { exclusions: false }),
          sql`${contacts.emailConsent} = 'unsubscribed'`,
        ),
      ),
  ]);
  const people = await tx
    .select({
      id: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      email: contacts.email,
      phone: contacts.phone,
      city: sql<string | null>`${contacts.address}->>'city'`,
      type: contacts.type,
      lastJob: sql<string | null>`${lastJobDone}::text`,
      jobsDone: sql<
        string[]
      >`coalesce((select array_agg(distinct j.type::text) from jobs j where j.contact_id = ${CONTACT_ID} and j.status = 'complete' and j.deleted_at is null), '{}')`,
    })
    .from(contacts)
    .where(audienceWhere(f))
    .orderBy(asc(contacts.lastName), asc(contacts.firstName))
    .limit(limit);
  return {
    count: inside[0].n,
    matched: before[0].n,
    leftOut: {
      doNotService: dns[0].n,
      watch: f.includeWatch ? 0 : watch[0].n,
      unsubscribed: f.channel === "email" ? unsub[0].n : 0,
    },
    people: people.map((p) => ({
      ...p,
      name: contactName(p),
      jobsDone: p.jobsDone.map((t) => JOB_LABELS[t] ?? t),
    })),
  };
}

export const listAudiences = (tx: Tx) =>
  tx
    .select()
    .from(audiences)
    .where(isNull(audiences.deletedAt))
    .orderBy(desc(audiences.updatedAt));
export const getAudience = async (tx: Tx, id: string) =>
  (
    await tx
      .select()
      .from(audiences)
      .where(and(eq(audiences.id, id), isNull(audiences.deletedAt)))
  )[0] ?? null;

export async function saveAudience(
  tx: Tx,
  ctx: TenantContext,
  input: {
    id?: string;
    name: string;
    description: string | null;
    filters: AudienceFilters;
  },
) {
  if (input.id) {
    const rows = await tx
      .update(audiences)
      .set({
        name: input.name,
        description: input.description,
        filters: input.filters,
        updatedAt: new Date(),
      })
      .where(and(eq(audiences.id, input.id), isNull(audiences.deletedAt)))
      .returning({ id: audiences.id });
    if (rows.length)
      await audit(tx, ctx, "audience.update", {
        type: "audience",
        id: input.id,
      });
    return rows[0]?.id ?? null;
  }
  const [row] = await tx
    .insert(audiences)
    .values({
      organizationId: ctx.organizationId,
      name: input.name,
      description: input.description,
      filters: input.filters,
      createdBy: ctx.profileId,
    })
    .returning({ id: audiences.id });
  await audit(tx, ctx, "audience.create", { type: "audience", id: row.id });
  return row.id;
}

export async function trashAudience(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(audiences)
    .set({ deletedAt: new Date() })
    .where(and(eq(audiences.id, id), isNull(audiences.deletedAt)))
    .returning({ id: audiences.id });
  if (rows.length)
    await audit(tx, ctx, "audience.trash", { type: "audience", id });
  return rows.length > 0;
}

// Everyone in an audience as CSV: emails for any email tool, mailing
// addresses for flyers and postcards. Exclusions apply here too.
export async function exportAudience(
  tx: Tx,
  ctx: TenantContext,
  a: { id: string; name: string; filters: AudienceFilters },
) {
  const rows = await tx
    .select({
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      email: contacts.email,
      phone: contacts.phone,
      address: contacts.address,
      type: contacts.type,
      emailConsent: contacts.emailConsent,
      lastJob: sql<string | null>`${lastJobDone}::text`,
    })
    .from(contacts)
    .where(audienceWhere(a.filters))
    .orderBy(asc(contacts.lastName), asc(contacts.firstName));
  await audit(
    tx,
    ctx,
    "audience.export",
    { type: "audience", id: a.id },
    { rows: rows.length },
  );
  return toCsv(
    [
      "First Name",
      "Last Name",
      "Email",
      "Phone",
      "Street",
      "Unit",
      "City",
      "State",
      "ZIP",
      "Type",
      "Email Permission",
      "Last Job Finished",
    ],
    rows.map((r) => [
      r.firstName,
      r.lastName,
      r.email,
      r.phone,
      r.address.line1,
      r.address.line2,
      r.address.city,
      r.address.state,
      r.address.zip,
      label(r.type),
      r.emailConsent,
      r.lastJob,
    ]),
  );
}

// Starting points that cover the repeat-business plays most contractors run.
export const AUDIENCE_IDEAS: {
  name: string;
  description: string;
  filters: AudienceFilters;
}[] = [
  {
    name: "Roof clients without gutters or siding",
    description: "Finished a roof with us, never had gutters or siding done.",
    filters: {
      jobTypesDone: ["roof", "insurance_roof"],
      jobTypesNotDone: ["gutters", "siding"],
      channel: "any",
    },
  },
  {
    name: "Past clients, 1 to 3 years out",
    description: "Good time to check in and offer the next project.",
    filters: {
      types: ["past_client", "customer"],
      lastJobMonthsMin: 12,
      lastJobMonthsMax: 36,
      channel: "email",
    },
  },
  {
    name: "Leads that went quiet",
    description: "Never bought; worth a seasonal special.",
    filters: { stages: ["lost", "dormant"], channel: "email" },
  },
  {
    name: "Flyer list: past clients",
    description: "Mailing addresses for postcards and door hangers.",
    filters: { types: ["past_client", "customer"], channel: "mail" },
  },
];
