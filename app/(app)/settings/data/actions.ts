"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tenantQuery } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { CONTACT_TARGETS, ImportError, runImport, saveMapping, undoImport } from "@/lib/data/contacts-import";

const ADMINS = ["owner", "admin"] as const;
const TARGETS = new Set<string>(CONTACT_TARGETS.map((t) => t.key));
const MATCH = ["email", "phone", "name_address"];

// Saves the column choices and duplicate rule, then shows the preview again.
export async function saveMappingAction(id: string, form: FormData) {
  if (!isUuid(id)) return;
  const mapping: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("col:") || typeof v !== "string" || !v) continue;
    if (TARGETS.has(v) || /^cf:[a-z0-9_]{1,64}$/.test(v)) mapping[k.slice(4)] = v;
  }
  const match = form.getAll("match").map(String).filter((m) => MATCH.includes(m));
  const action = ["skip", "update", "create"].includes(String(form.get("action"))) ? (String(form.get("action")) as "skip") : "skip";
  await tenantQuery((tx) => saveMapping(tx, id, mapping, { match, action }), ADMINS);
  revalidatePath(`/settings/data/import/${id}`);
}

export async function runImportAction(id: string) {
  if (!isUuid(id)) return { error: "Unknown import." };
  try {
    const r = await tenantQuery((tx, s) => runImport(tx, s, id), ADMINS);
    if (!r) return { error: "This import already ran." };
  } catch (e) {
    if (e instanceof ImportError) return { error: e.message };
    throw e;
  }
  revalidatePath("/contacts");
  revalidatePath("/settings/data");
  redirect(`/settings/data/import/${id}`);
}

export async function undoImportAction(id: string) {
  if (!isUuid(id)) return;
  await tenantQuery((tx, s) => undoImport(tx, s, id), ADMINS);
  revalidatePath("/contacts");
  revalidatePath("/settings/data");
  revalidatePath(`/settings/data/import/${id}`);
}
