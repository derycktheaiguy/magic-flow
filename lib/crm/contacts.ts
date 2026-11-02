import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { companies, contacts, customFieldDefs, profiles } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { addActivity } from "./activities";
import { companyOptions } from "./companies";
import { contactName, label, likePattern, type ContactInput, type LifecycleStage } from "./shared";
import { allTagNames, setTags, tagsFor } from "./tags";

export type ContactFilter = { q?: string; stage?: LifecycleStage; companyId?: string; limit?: number; offset?: number };

export async function listContacts(tx: Tx, f: ContactFilter = {}) {
  const where: (SQL | undefined)[] = [isNull(contacts.deletedAt)];
  if (f.q) {
    const p = likePattern(f.q);
    const digits = f.q.replace(/\D/g, "");
    where.push(
      or(
        ilike(sql`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`, p),
        ilike(contacts.email, p),
        ilike(companies.name, p),
        digits.length >= 3 ? ilike(sql`regexp_replace(coalesce(${contacts.phone}, ''), '\\D', '', 'g')`, `%${digits}%`) : undefined,
        // Alternate contacts: a spouse's name or a tenant's number finds the client too.
        sql`exists (select 1 from jsonb_array_elements(${contacts.alternateContacts}) a
          where a->>'name' ilike ${p} or a->>'email' ilike ${p}
          ${digits.length >= 3 ? sql`or regexp_replace(coalesce(a->>'phone', ''), '\\D', '', 'g') like ${`%${digits}%`}` : sql``})`,
      ),
    );
  }
  if (f.stage) where.push(eq(contacts.lifecycleStage, f.stage));
  if (f.companyId) where.push(eq(contacts.companyId, f.companyId));
  const rows = await tx
    .select({
      id: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      email: contacts.email,
      phone: contacts.phone,
      type: contacts.type,
      lifecycleStage: contacts.lifecycleStage,
      aiScore: contacts.aiScore,
      lastActivityAt: contacts.lastActivityAt,
      companyId: contacts.companyId,
      companyName: companies.name,
      ownerName: profiles.fullName,
    })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .leftJoin(profiles, eq(profiles.id, contacts.ownerId))
    .where(and(...where))
    .orderBy(desc(sql`coalesce(${contacts.lastActivityAt}, ${contacts.createdAt})`), asc(contacts.lastName))
    .limit(f.limit ?? 50)
    .offset(f.offset ?? 0);
  const tagMap = await tagsFor(tx, "contact", rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, tags: tagMap.get(r.id) ?? [] }));
}

export async function getContact(tx: Tx, id: string) {
  const [row] = await tx
    .select({ contact: contacts, companyName: companies.name, ownerName: profiles.fullName })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .leftJoin(profiles, eq(profiles.id, contacts.ownerId))
    .where(and(eq(contacts.id, id), isNull(contacts.deletedAt)));
  if (!row) return null;
  const tagMap = await tagsFor(tx, "contact", [id]);
  return { ...row.contact, companyName: row.companyName, ownerName: row.ownerName, tags: tagMap.get(id) ?? [] };
}

export async function createContact(tx: Tx, ctx: TenantContext, input: ContactInput, customFields: Record<string, unknown>) {
  const { tags, ...fields } = input;
  const [row] = await tx
    .insert(contacts)
    .values({ ...fields, customFields, organizationId: ctx.organizationId, ownerId: fields.ownerId ?? ctx.profileId })
    .returning({ id: contacts.id });
  await setTags(tx, ctx, { type: "contact", id: row.id }, tags);
  await audit(tx, ctx, "contact.create", { type: "contact", id: row.id });
  return row.id;
}

export async function updateContact(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  input: ContactInput,
  customFields: Record<string, unknown>,
) {
  const before = await getContact(tx, id);
  if (!before) return false;
  const { tags, ...fields } = input;
  const consentChanged = before.emailConsent !== fields.emailConsent || before.smsConsent !== fields.smsConsent;
  await tx
    .update(contacts)
    .set({ ...fields, customFields, ...(consentChanged && { consentUpdatedAt: new Date() }), updatedAt: new Date() })
    .where(eq(contacts.id, id));
  if (before.standing !== fields.standing)
    await addActivity(tx, ctx, { type: "contact", id }, {
      type: "status_change",
      body: `${label(before.standing)} → ${label(fields.standing)}${fields.standingReason ? `: ${fields.standingReason}` : ""}`,
      metadata: { field: "standing", from: before.standing, to: fields.standing },
    });
  if (consentChanged)
    await addActivity(tx, ctx, { type: "contact", id }, {
      type: "system",
      body: `Marketing permission: email ${label(fields.emailConsent).toLowerCase()}, texts ${label(fields.smsConsent).toLowerCase()}`,
      metadata: { field: "consent", email: fields.emailConsent, sms: fields.smsConsent },
    });
  await setTags(tx, ctx, { type: "contact", id }, tags);
  if (before.lifecycleStage !== fields.lifecycleStage)
    await addActivity(tx, ctx, { type: "contact", id }, {
      type: "status_change",
      body: `${label(before.lifecycleStage)} → ${label(fields.lifecycleStage)}`,
      metadata: { field: "lifecycle_stage", from: before.lifecycleStage, to: fields.lifecycleStage },
    });
  await audit(tx, ctx, "contact.update", { type: "contact", id });
  return true;
}

// Soft delete: the contact leaves lists and search but keeps its history.
export async function trashContact(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(contacts)
    .set({ deletedAt: new Date() })
    .where(and(eq(contacts.id, id), isNull(contacts.deletedAt)))
    .returning({ firstName: contacts.firstName, lastName: contacts.lastName });
  if (rows.length) await audit(tx, ctx, "contact.trash", { type: "contact", id }, { name: contactName(rows[0]) });
  return rows.length > 0;
}

export const stageCounts = (tx: Tx) =>
  tx
    .select({ stage: contacts.lifecycleStage, n: sql<number>`count(*)::int` })
    .from(contacts)
    .where(isNull(contacts.deletedAt))
    .groupBy(contacts.lifecycleStage);

// Everything the contact form needs to offer as choices.
export async function contactFormOptions(tx: Tx) {
  const [companyList, people, tagNames, defs] = await Promise.all([
    companyOptions(tx),
    tx.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles).where(eq(profiles.isActive, true)).orderBy(asc(profiles.fullName)),
    allTagNames(tx),
    tx
      .select({ key: customFieldDefs.key, label: customFieldDefs.label, type: customFieldDefs.type, options: customFieldDefs.options, required: customFieldDefs.required })
      .from(customFieldDefs)
      .where(eq(customFieldDefs.entity, "contact"))
      .orderBy(asc(customFieldDefs.position)),
  ]);
  return { companies: companyList, people, tagSuggestions: tagNames.map((t) => t.name), defs };
}

// People already here who look like the one being added: same email, same
// phone (last 10 digits), or same first and last name.
export async function findDuplicates(tx: Tx, input: { firstName: string; lastName: string | null; email: string | null; phone: string | null }) {
  const digits = (input.phone ?? "").replace(/\D/g, "").slice(-10);
  const rows = await tx
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
    .from(contacts)
    .where(
      and(
        isNull(contacts.deletedAt),
        or(
          input.email ? sql`lower(${contacts.email}) = ${input.email.toLowerCase()}` : undefined,
          digits.length >= 7 ? sql`right(regexp_replace(coalesce(${contacts.phone}, ''), '\\D', '', 'g'), 10) = ${digits}` : undefined,
          input.lastName
            ? sql`lower(${contacts.firstName}) = ${input.firstName.toLowerCase()} and lower(${contacts.lastName}) = ${input.lastName.toLowerCase()}`
            : undefined,
        ),
      ),
    )
    .limit(5);
  return rows.map((r) => ({
    id: r.id,
    name: contactName(r),
    reason:
      input.email && r.email?.toLowerCase() === input.email.toLowerCase()
        ? "same email"
        : digits.length >= 7 && (r.phone ?? "").replace(/\D/g, "").slice(-10) === digits
          ? "same phone"
          : "same name",
  }));
}
