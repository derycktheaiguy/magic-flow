import { and, asc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { companies, contacts, customFieldDefs } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { likePattern, type CompanyInput } from "./shared";
import { allTagNames, setTags, tagsFor } from "./tags";

export async function listCompanies(tx: Tx, f: { q?: string; limit?: number; offset?: number } = {}) {
  const where: (SQL | undefined)[] = [isNull(companies.deletedAt)];
  if (f.q) {
    const p = likePattern(f.q);
    where.push(or(ilike(companies.name, p), ilike(companies.website, p), ilike(companies.industry, p)));
  }
  const rows = await tx
    .select({
      id: companies.id,
      name: companies.name,
      type: companies.type,
      phone: companies.phone,
      website: companies.website,
      // Spelled out: drizzle drops table names on columns in a select, which
      // would make the subquery compare the contact's own id.
      contactCount: sql<number>`(select count(*)::int from contacts c where c.company_id = "companies"."id" and c.deleted_at is null)`,
    })
    .from(companies)
    .where(and(...where))
    .orderBy(asc(companies.name))
    .limit(f.limit ?? 50)
    .offset(f.offset ?? 0);
  const tagMap = await tagsFor(tx, "company", rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, tags: tagMap.get(r.id) ?? [] }));
}

// Small list for pickers on the contact form.
export const companyOptions = (tx: Tx) =>
  tx
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(isNull(companies.deletedAt))
    .orderBy(asc(companies.name))
    .limit(500);

export async function getCompany(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)));
  if (!row) return null;
  const tagMap = await tagsFor(tx, "company", [id]);
  return { ...row, tags: tagMap.get(id) ?? [] };
}

export async function createCompany(tx: Tx, ctx: TenantContext, input: CompanyInput, customFields: Record<string, unknown>) {
  const { tags, ...fields } = input;
  const [row] = await tx
    .insert(companies)
    .values({ ...fields, customFields, organizationId: ctx.organizationId })
    .returning({ id: companies.id });
  await setTags(tx, ctx, { type: "company", id: row.id }, tags);
  await audit(tx, ctx, "company.create", { type: "company", id: row.id });
  return row.id;
}

export async function updateCompany(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  input: CompanyInput,
  customFields: Record<string, unknown>,
) {
  const { tags, ...fields } = input;
  const rows = await tx
    .update(companies)
    .set({ ...fields, customFields, updatedAt: new Date() })
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .returning({ id: companies.id });
  if (!rows.length) return false;
  await setTags(tx, ctx, { type: "company", id }, tags);
  await audit(tx, ctx, "company.update", { type: "company", id });
  return true;
}

// Soft delete. Its contacts stay and simply lose the company link.
export async function trashCompany(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(companies)
    .set({ deletedAt: new Date() })
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .returning({ name: companies.name });
  if (!rows.length) return false;
  await tx.update(contacts).set({ companyId: null, updatedAt: new Date() }).where(eq(contacts.companyId, id));
  await audit(tx, ctx, "company.trash", { type: "company", id }, { name: rows[0].name });
  return true;
}

export async function companyFormOptions(tx: Tx) {
  const [tagNames, defs] = await Promise.all([
    allTagNames(tx),
    tx
      .select({ key: customFieldDefs.key, label: customFieldDefs.label, type: customFieldDefs.type, options: customFieldDefs.options, required: customFieldDefs.required })
      .from(customFieldDefs)
      .where(eq(customFieldDefs.entity, "company"))
      .orderBy(asc(customFieldDefs.position)),
  ]);
  return { tagSuggestions: tagNames.map((t) => t.name), defs };
}
