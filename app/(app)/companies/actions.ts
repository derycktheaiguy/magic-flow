"use server";

import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import { createCompany, trashCompany, updateCompany } from "@/lib/crm/companies";
import { companyInput, CRM_EDITORS, formAddress } from "@/lib/crm/shared";
import { customFieldDefs } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tenant";
import { readCustomFields } from "@/lib/extensions/custom-fields";
import { customFieldErrors, formValues, zodFieldErrors } from "@/lib/forms";

const companyDefs = (tx: Tx) =>
  tx.select().from(customFieldDefs).where(eq(customFieldDefs.entity, "company")).orderBy(asc(customFieldDefs.position));

const parse = (form: FormData) =>
  companyInput.safeParse({ ...Object.fromEntries(form), address: formAddress(form), tags: String(form.get("tags") ?? "") });

export async function createCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  const r = await tenantQuery(async (tx, s) => {
    const { values, errors } = readCustomFields(await companyDefs(tx), form);
    const fieldErrors = customFieldErrors(errors);
    if (fieldErrors) return { fieldErrors };
    return { id: await createCompany(tx, s, parsed.data, values) };
  }, CRM_EDITORS);
  if (r.fieldErrors) return { fieldErrors: r.fieldErrors, values: formValues(form) };
  revalidatePath("/companies");
  redirect(`/companies/${r.id}`);
}

export async function updateCompanyAction(id: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  const r = await tenantQuery(async (tx, s) => {
    const { values, errors } = readCustomFields(await companyDefs(tx), form);
    const fieldErrors = customFieldErrors(errors);
    if (fieldErrors) return { fieldErrors };
    return { ok: await updateCompany(tx, s, id, parsed.data, values) };
  }, CRM_EDITORS);
  if (r.fieldErrors) return { fieldErrors: r.fieldErrors, values: formValues(form) };
  if (!r.ok) return { error: "This company was removed." };
  revalidatePath("/companies");
  redirect(`/companies/${id}`);
}

export async function trashCompanyAction(id: string) {
  await tenantQuery((tx, s) => trashCompany(tx, s, id), CRM_EDITORS);
  revalidatePath("/companies");
  revalidatePath("/contacts");
  redirect("/companies");
}
