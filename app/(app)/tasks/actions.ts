"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { formValues, zodFieldErrors } from "@/lib/forms";
import { createTask, setTaskDone, taskInput, trashTask, type TaskSubject } from "@/lib/projects/tasks";

const PATHS: Record<string, string> = { contact: "contacts", opportunity: "deals", job: "jobs" };
const refresh = (s: { subjectType: string; subjectId: string } | null) => {
  revalidatePath("/tasks");
  if (s) revalidatePath(`/${PATHS[s.subjectType]}/${s.subjectId}`);
};

export async function addTaskAction(subject: TaskSubject, _: FormState, form: FormData): Promise<FormState> {
  if (!(subject.type in PATHS) || !isUuid(subject.id)) return { error: "Tasks are not available here." };
  const parsed = taskInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  try {
    const id = await tenantQuery((tx, s) => createTask(tx, s, subject, parsed.data), CRM_NOTE_TAKERS);
    if (!id) return { error: "This record was removed, or that phase is not on this job.", values: formValues(form) };
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23503") return { error: "That person was removed. Pick again.", values: formValues(form) };
    throw e;
  }
  refresh({ subjectType: subject.type, subjectId: subject.id });
  return { ok: "Task added." };
}

export async function setTaskDoneAction(id: string, done: boolean) {
  if (!isUuid(id)) return;
  refresh(await tenantQuery((tx, s) => setTaskDone(tx, s, id, done === true), CRM_NOTE_TAKERS));
}

export async function trashTaskAction(id: string) {
  if (!isUuid(id)) return;
  refresh(await tenantQuery((tx, s) => trashTask(tx, s, id), CRM_NOTE_TAKERS));
}
