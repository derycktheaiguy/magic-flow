"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/app/form-bits";
import { tenantQuery } from "@/lib/auth/session";
import {
  makeDefault,
  providerForTest,
  providerInput,
  recordTest,
  removeProvider,
  saveProvider,
  test,
} from "@/lib/ai/configs";
import { isUuid } from "@/lib/crm/shared";
import { zodFieldErrors } from "@/lib/forms";

const ADMINS = ["owner", "admin"] as const;

export async function saveProviderAction(
  id: string | null,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (id && !isUuid(id)) return { error: "Unknown provider." };
  const parsed = providerInput.safeParse(Object.fromEntries(form));
  // The key is never echoed back into the form.
  const values = Object.fromEntries(
    [...form.entries()].filter(
      ([k, v]) => k !== "apiKey" && typeof v === "string",
    ),
  ) as Record<string, string>;
  if (!parsed.success)
    return { fieldErrors: zodFieldErrors(parsed.error), values };
  const saved = await tenantQuery(
    (tx, s) => saveProvider(tx, s, parsed.data, id ?? undefined),
    ADMINS,
  );
  if (!saved) return { error: "This provider was removed." };
  revalidatePath("/settings/ai");
  return {
    ok: id
      ? "Saved. Press Test to check it."
      : "Added. Press Test to check it.",
  };
}

export async function testProviderAction(id: string) {
  if (!isUuid(id)) return { ok: false, message: "Unknown provider." };
  const p = await tenantQuery((tx) => providerForTest(tx, id), ADMINS);
  if (!p) return { ok: false, message: "This provider was removed." };
  const r = await test(p);
  await tenantQuery((tx) => recordTest(tx, id, r), ADMINS);
  revalidatePath("/settings/ai");
  return r;
}

export async function makeDefaultAction(id: string) {
  if (!isUuid(id)) return;
  await tenantQuery((tx, s) => makeDefault(tx, s, id), ADMINS);
  revalidatePath("/settings/ai");
}

export async function removeProviderAction(id: string) {
  if (!isUuid(id)) return;
  await tenantQuery((tx, s) => removeProvider(tx, s, id), ADMINS);
  revalidatePath("/settings/ai");
}
