import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { taggables, tags } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";

export type Subject = { type: "contact" | "company" | "job" | "opportunity" | "property"; id: string };

export async function tagsFor(tx: Tx, subjectType: Subject["type"], ids: string[]) {
  if (ids.length === 0) return new Map<string, string[]>();
  const rows = await tx
    .select({ subjectId: taggables.subjectId, name: tags.name })
    .from(taggables)
    .innerJoin(tags, eq(tags.id, taggables.tagId))
    .where(and(eq(taggables.subjectType, subjectType), inArray(taggables.subjectId, ids)))
    .orderBy(asc(tags.name));
  const map = new Map<string, string[]>();
  for (const r of rows) map.set(r.subjectId, [...(map.get(r.subjectId) ?? []), r.name]);
  return map;
}

export const allTagNames = (tx: Tx) => tx.select({ name: tags.name }).from(tags).orderBy(asc(tags.name));

// Replaces a record's tags with `names`, creating any tag that does not exist
// yet. Tag names match case-insensitively.
export async function setTags(tx: Tx, ctx: TenantContext, subject: Subject, names: string[]) {
  const ids: string[] = [];
  for (const name of names) {
    await tx.insert(tags).values({ organizationId: ctx.organizationId, name }).onConflictDoNothing();
    const [row] = await tx.select({ id: tags.id }).from(tags).where(sql`lower(${tags.name}) = lower(${name})`);
    ids.push(row.id);
  }
  await tx.delete(taggables).where(and(eq(taggables.subjectType, subject.type), eq(taggables.subjectId, subject.id)));
  if (ids.length)
    await tx
      .insert(taggables)
      .values(ids.map((tagId) => ({ organizationId: ctx.organizationId, tagId, subjectType: subject.type, subjectId: subject.id })));
}
