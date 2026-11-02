"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import {
  createEvent,
  eventInput,
  trashEvent,
  updateEvent,
  type EventSubject,
} from "@/lib/calendar/events";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { formValues, zodFieldErrors } from "@/lib/forms";

const PATHS: Record<string, string> = {
  contact: "contacts",
  opportunity: "deals",
  job: "jobs",
};
const parse = (form: FormData) =>
  eventInput.safeParse({
    ...Object.fromEntries(form),
    attendees: form.getAll("attendees").map(String),
  });

const back = (form: FormData) => {
  const date = String(form.get("date") ?? "");
  return `/calendar?view=week&date=${/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ""}`;
};

const fkError = (e: unknown, form: FormData): FormState => {
  if ((e as { cause?: { code?: string } }).cause?.code === "23503")
    return {
      error: "One of those people was removed. Pick again.",
      values: formValues(form),
    };
  throw e;
};

export async function createEventAction(
  subject: EventSubject | null,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (subject && (!(subject.type in PATHS) || !isUuid(subject.id)))
    return { error: "Unknown record." };
  const parsed = parse(form);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: formValues(form),
    };
  try {
    const id = await tenantQuery(
      (tx, s) => createEvent(tx, s, parsed.data, subject),
      CRM_NOTE_TAKERS,
    );
    if (!id)
      return { error: "That record was removed.", values: formValues(form) };
  } catch (e) {
    return fkError(e, form);
  }
  revalidatePath("/calendar");
  if (subject) {
    revalidatePath(`/${PATHS[subject.type]}/${subject.id}`);
    redirect(`/${PATHS[subject.type]}/${subject.id}`);
  }
  redirect(back(form));
}

export async function updateEventAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: formValues(form),
    };
  try {
    if (
      !(await tenantQuery(
        (tx, s) => updateEvent(tx, s, id, parsed.data),
        CRM_NOTE_TAKERS,
      ))
    )
      return { error: "This event was removed." };
  } catch (e) {
    return fkError(e, form);
  }
  revalidatePath("/calendar");
  redirect(back(form));
}

export async function trashEventAction(id: string) {
  await tenantQuery((tx, s) => trashEvent(tx, s, id), CRM_NOTE_TAKERS);
  revalidatePath("/calendar");
  redirect("/calendar");
}
