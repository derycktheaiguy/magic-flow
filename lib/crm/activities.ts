import { and, desc, eq, inArray } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { activities, contacts, profiles } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import type { Subject } from "./tags";

export const NOTE_TYPES = ["note", "call", "email", "sms", "meeting"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export async function timeline(tx: Tx, subject: Subject, limit = 100) {
  return tx
    .select({
      id: activities.id,
      type: activities.type,
      body: activities.body,
      pinned: activities.pinned,
      metadata: activities.metadata,
      occurredAt: activities.occurredAt,
      actorId: activities.actorId,
      actorName: profiles.fullName,
    })
    .from(activities)
    .leftJoin(profiles, eq(profiles.id, activities.actorId))
    .where(and(eq(activities.subjectType, subject.type), eq(activities.subjectId, subject.id)))
    .orderBy(desc(activities.occurredAt))
    .limit(limit);
}

// Finds @mentions of active teammates. "@Dana" matches a first name and
// "@Dana Ruiz" a full name, case-insensitively, so no special markup is needed.
export function findMentions(body: string, people: { id: string; fullName: string }[]) {
  const text = body.toLowerCase();
  const at = (name: string) => new RegExp(`(^|[^\\w@])@${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`).test(text);
  return people.filter((p) => at(p.fullName) || at(p.fullName.split(/\s+/)[0])).map((p) => p.id);
}

export async function addActivity(
  tx: Tx,
  ctx: TenantContext,
  subject: Subject,
  entry: { type: NoteType | "status_change" | "system"; body?: string; metadata?: Record<string, unknown> },
) {
  let mentions: string[] = [];
  if (entry.body?.includes("@")) {
    const people = await tx
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.isActive, true));
    mentions = findMentions(entry.body, people).filter((id) => id !== ctx.profileId);
  }
  const now = new Date();
  const [row] = await tx
    .insert(activities)
    .values({
      organizationId: ctx.organizationId,
      actorId: ctx.profileId,
      subjectType: subject.type,
      subjectId: subject.id,
      type: entry.type,
      body: entry.body,
      mentions,
      metadata: entry.metadata ?? {},
      occurredAt: now,
    })
    .returning({ id: activities.id });
  if (subject.type === "contact")
    await tx.update(contacts).set({ lastActivityAt: now }).where(eq(contacts.id, subject.id));
  return { id: row.id, mentions };
}

// Removes a note the caller wrote. Status changes and system entries stay.
export async function deleteOwnNote(tx: Tx, ctx: TenantContext, id: string) {
  const deleted = await tx
    .delete(activities)
    .where(and(eq(activities.id, id), eq(activities.actorId, ctx.profileId), inArray(activities.type, [...NOTE_TYPES])))
    .returning({ id: activities.id });
  return deleted.length > 0;
}

// Pins a note to the top of the record. Any note taker may pin any note, so the
// whole team sees what matters about a client first.
export async function setPinned(tx: Tx, ctx: TenantContext, id: string, pinned: boolean) {
  const rows = await tx
    .update(activities)
    .set({ pinned, updatedAt: new Date() })
    .where(and(eq(activities.id, id), inArray(activities.type, [...NOTE_TYPES])))
    .returning({ subjectType: activities.subjectType, subjectId: activities.subjectId });
  if (rows.length) await audit(tx, ctx, pinned ? "note.pin" : "note.unpin", { type: "activity", id });
  return rows[0] ?? null;
}
