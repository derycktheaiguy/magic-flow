"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS, formAddress } from "@/lib/crm/shared";
import { formValues, zodFieldErrors } from "@/lib/forms";
import {
  createProperty,
  propertyInput,
  trashProperty,
  updateProperty,
} from "@/lib/properties/properties";

const parse = (form: FormData) =>
  propertyInput.safeParse({
    ...Object.fromEntries(form),
    address: formAddress(form),
  });

export async function createPropertyAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success)
    return {
      fieldErrors: zodFieldErrors(parsed.error),
      values: formValues(form),
    };
  const id = await tenantQuery(
    (tx, s) => createProperty(tx, s, parsed.data),
    CRM_EDITORS,
  );
  if (!id)
    return {
      error: "That client was removed. Pick another.",
      values: formValues(form),
    };
  revalidatePath(`/contacts/${parsed.data.contactId}`);
  redirect(`/properties/${id}`);
}

export async function updatePropertyAction(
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
  if (
    !(await tenantQuery(
      (tx, s) => updateProperty(tx, s, id, parsed.data),
      CRM_EDITORS,
    ))
  )
    return {
      error: "This property or client was removed.",
      values: formValues(form),
    };
  revalidatePath(`/properties/${id}`);
  redirect(`/properties/${id}`);
}

export async function trashPropertyAction(id: string, contactId: string) {
  await tenantQuery((tx, s) => trashProperty(tx, s, id), CRM_EDITORS);
  revalidatePath(`/contacts/${contactId}`);
  redirect(`/contacts/${contactId}`);
}
