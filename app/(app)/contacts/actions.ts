"use server";

import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import { createContact, findDuplicates, trashContact, updateContact } from "@/lib/crm/contacts";
import { contactInput, CRM_EDITORS, formAddress, formAlternates } from "@/lib/crm/shared";
import { customFieldDefs } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tenant";
import { readCustomFields } from "@/lib/extensions/custom-fields";
import { customFieldErrors, formValues, zodFieldErrors } from "@/lib/forms";

const contactDefs = (tx: Tx) =>
  tx.select().from(customFieldDefs).where(eq(customFieldDefs.entity, "contact")).orderBy(asc(customFieldDefs.position));

const parse = (form: FormData) =>
  contactInput.safeParse({
    ...Object.fromEntries(form),
    address: formAddress(form),
    alternateContacts: formAlternates(form),
    tags: String(form.get("tags") ?? ""),
  });

const refErrors = (e: unknown): FormState => {
  if ((e as { cause?: { code?: string } }).cause?.code === "23503") return { error: "That company or owner no longer exists. Pick again." };
  throw e;
};

export async function createContactAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  let id: string;
  try {
    const r = await tenantQuery(async (tx, s) => {
      const { values, errors } = readCustomFields(await contactDefs(tx), form);
      const fieldErrors = customFieldErrors(errors);
      if (fieldErrors) return { fieldErrors };
      // Stop the same client being entered twice unless the user says it's someone else.
      if (form.get("confirmDuplicate") !== "on") {
        const duplicates = await findDuplicates(tx, parsed.data);
        if (duplicates.length) return { duplicates };
      }
      return { id: await createContact(tx, s, parsed.data, values) };
    }, CRM_EDITORS);
    if (r.duplicates) return { duplicates: r.duplicates, values: formValues(form) };
    if (r.fieldErrors) return { fieldErrors: r.fieldErrors, values: formValues(form) };
    id = r.id;
  } catch (e) {
    return refErrors(e);
  }
  revalidatePath("/contacts");
  redirect(`/contacts/${id}`);
}

export async function updateContactAction(id: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  try {
    const r = await tenantQuery(async (tx, s) => {
      const { values, errors } = readCustomFields(await contactDefs(tx), form);
      const fieldErrors = customFieldErrors(errors);
      if (fieldErrors) return { fieldErrors };
      return { ok: await updateContact(tx, s, id, parsed.data, values) };
    }, CRM_EDITORS);
    if (r.fieldErrors) return { fieldErrors: r.fieldErrors, values: formValues(form) };
    if (!r.ok) return { error: "This contact was removed." };
  } catch (e) {
    return refErrors(e);
  }
  revalidatePath("/contacts");
  redirect(`/contacts/${id}`);
}

export async function trashContactAction(id: string) {
  await tenantQuery((tx, s) => trashContact(tx, s, id), CRM_EDITORS);
  revalidatePath("/contacts");
  redirect("/contacts");
}
