"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import { createDeal, dealInput, moveDeal, trashDeal, updateDeal } from "@/lib/boards/deals";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { formValues, zodFieldErrors } from "@/lib/forms";

const parse = (form: FormData) => dealInput.safeParse(Object.fromEntries(form));

const refErrors = (e: unknown): FormState => {
  if ((e as { cause?: { code?: string } }).cause?.code === "23503") return { error: "That contact, stage or owner no longer exists. Pick again." };
  throw e;
};

export async function createDealAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  let id: string | null;
  try {
    id = await tenantQuery((tx, s) => createDeal(tx, s, parsed.data), CRM_EDITORS);
  } catch (e) {
    return { ...refErrors(e), values: formValues(form) };
  }
  if (!id) return { error: "That contact or stage no longer exists. Pick again.", values: formValues(form) };
  revalidatePath("/boards", "layout");
  redirect(`/deals/${id}`);
}

export async function updateDealAction(id: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = parse(form);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values: formValues(form) };
  try {
    const ok = await tenantQuery((tx, s) => updateDeal(tx, s, id, parsed.data), CRM_EDITORS);
    if (!ok) return { error: "This deal was removed or moved to another board.", values: formValues(form) };
  } catch (e) {
    return { ...refErrors(e), values: formValues(form) };
  }
  revalidatePath("/boards", "layout");
  revalidatePath(`/deals/${id}`);
  redirect(`/deals/${id}`);
}

// Called by drag and drop on the board. Returns an error message instead of
// throwing so the card can snap back.
export async function moveDealAction(id: string, stageId: string, lostReason?: string) {
  if (!isUuid(id) || !isUuid(stageId)) return { ok: false as const, error: "Something went wrong. Refresh and try again." };
  const r = await tenantQuery((tx, s) => moveDeal(tx, s, id, stageId, { lostReason: lostReason?.trim().slice(0, 500) || null }), CRM_EDITORS);
  revalidatePath("/boards", "layout");
  revalidatePath(`/deals/${id}`);
  return r;
}

export async function trashDealAction(id: string) {
  await tenantQuery((tx, s) => trashDeal(tx, s, id), CRM_EDITORS);
  revalidatePath("/boards", "layout");
  redirect("/boards");
}
