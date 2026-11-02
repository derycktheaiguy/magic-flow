"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/app/form-bits";
import { forgetNote, queueNote, runNoteExtractions } from "@/lib/ai/memory";
import { tenantQuery } from "@/lib/auth/session";
import { addActivity, deleteOwnNote, NOTE_TYPES, setPinned } from "@/lib/crm/activities";
import { getCompany } from "@/lib/crm/companies";
import { getDeal } from "@/lib/boards/deals";
import { getContact } from "@/lib/crm/contacts";
import { getJob } from "@/lib/projects/jobs";
import { getProperty } from "@/lib/properties/properties";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import type { Subject } from "@/lib/crm/tags";
import { db } from "@/lib/db/client";
import { activities } from "@/lib/db/schema";

const noteSchema = z.object({
  type: z.enum(NOTE_TYPES),
  body: z.string().trim().min(1, "Write something first.").max(10000),
});

const PATHS: Partial<Record<Subject["type"], string>> = { contact: "contacts", company: "companies", opportunity: "deals", job: "jobs", property: "properties" };
const pathFor = (s: Subject) => `/${PATHS[s.type] ?? "contacts"}/${s.id}`;

const exists = (tx: Parameters<Parameters<typeof tenantQuery>[0]>[0], s: Subject) =>
  s.type === "contact" ? getContact(tx, s.id) : s.type === "company" ? getCompany(tx, s.id) : s.type === "opportunity" ? getDeal(tx, s.id) : s.type === "job" ? getJob(tx, s.id) : s.type === "property" ? getProperty(tx, s.id) : null;

export async function addNoteAction(subject: Subject, _: FormState, form: FormData): Promise<FormState> {
  if (!(subject.type in PATHS) || !isUuid(subject.id)) return { error: "Notes are not available here yet." };
  const parsed = noteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: { body: parsed.error.issues[0].message } };
  const r = await tenantQuery(async (tx, s) => {
    if (!(await exists(tx, subject))) return null;
    const note = await addActivity(tx, s, subject, parsed.data);
    return { ...note, session: s, runId: await queueNote(tx, s, note.id, parsed.data.body) };
  }, CRM_NOTE_TAKERS);
  if (!r) return { error: "This record was removed." };
  revalidatePath(pathFor(subject));
  // The assistant reads the note for lasting facts after the reply is sent;
  // the queue row keeps it safe if that never happens.
  const { session, runId } = r;
  if (runId) after(() => runNoteExtractions(db, session, { ids: [runId] }).catch(() => {}));
  return { ok: r.mentions.length ? `Saved. ${r.mentions.length} teammate${r.mentions.length > 1 ? "s" : ""} mentioned.` : "Saved." };
}

export async function deleteNoteAction(id: string) {
  if (!isUuid(id)) return;
  const subject = await tenantQuery(async (tx, s) => {
    const [row] = await tx.select({ type: activities.subjectType, id: activities.subjectId }).from(activities).where(eq(activities.id, id));
    if (!row || !(await deleteOwnNote(tx, s, id))) return null;
    await forgetNote(tx, id);
    return row as Subject;
  }, CRM_NOTE_TAKERS);
  if (subject) revalidatePath(pathFor(subject));
}

export async function setPinnedAction(id: string, pinned: boolean) {
  if (!isUuid(id)) return;
  const subject = await tenantQuery((tx, s) => setPinned(tx, s, id, pinned === true), CRM_NOTE_TAKERS);
  if (subject) revalidatePath(pathFor({ type: subject.subjectType, id: subject.subjectId } as Subject));
}
