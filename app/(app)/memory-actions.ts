"use server";

import { revalidatePath } from "next/cache";
import {
  deleteMemory,
  editMemory,
  embedMemories,
  queueOlderNotes,
  runNoteExtractions,
  setMemoryStatus,
  unembedded,
} from "@/lib/ai/memory";
import { AiError, resolveProvider } from "@/lib/ai/gateway";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { db } from "@/lib/db/client";

const ADMINS = ["owner", "admin"] as const;
const PAGES = { contact: "contacts", company: "companies", job: "jobs" } as const;

function refresh(m: { scope: string; subjectId: string | null } | null) {
  revalidatePath("/settings/ai/memory");
  if (m?.subjectId && m.scope in PAGES)
    revalidatePath(`/${PAGES[m.scope as keyof typeof PAGES]}/${m.subjectId}`);
}

// Anyone who takes notes can confirm, correct or reject what the AI learned.
export async function memoryAction(id: string, action: "confirm" | "reject") {
  if (!isUuid(id)) return;
  refresh(await tenantQuery((tx, s) => setMemoryStatus(tx, s, id, action), CRM_NOTE_TAKERS));
}

export async function editMemoryAction(id: string, body: string) {
  if (!isUuid(id) || typeof body !== "string") return { error: "Unknown memory." };
  const r = await tenantQuery(async (tx, s) => {
    const row = await editMemory(tx, s, id, body);
    return row && { row, session: s };
  }, CRM_NOTE_TAKERS);
  if (!r) return { error: "Write at least a few words." };
  // Re-embed the corrected wording so search finds it by what it now says.
  try {
    const p = await tenantQuery((tx) => resolveProvider(tx, "embedding"));
    await embedMemories(db, r.session, p, [{ id: r.row.id, body: r.row.body }]);
  } catch {
    // No embedding model: the memory still shows on its record.
  }
  refresh(r.row);
  return { ok: true };
}

// Restoring and deleting are for owners and admins in Settings.
export async function restoreMemoryAction(id: string) {
  if (!isUuid(id)) return;
  refresh(await tenantQuery((tx, s) => setMemoryStatus(tx, s, id, "restore"), ADMINS));
}

export async function deleteMemoryAction(id: string) {
  if (!isUuid(id)) return;
  await tenantQuery((tx, s) => deleteMemory(tx, s, id), ADMINS);
  refresh(null);
}

// Reads notes that are waiting (including ones written before memory existed)
// and fills in missing search vectors. Runs a batch at a time.
export async function readNotesNowAction() {
  const session = await tenantQuery(async (tx, s) => {
    await queueOlderNotes(tx, s);
    return s;
  }, ADMINS);
  let result;
  try {
    result = await runNoteExtractions(db, session, { limit: 20 });
  } catch (e) {
    return { error: e instanceof AiError ? e.message : "Reading notes failed. Try again." };
  }
  try {
    const p = await tenantQuery((tx) => resolveProvider(tx, "embedding"));
    const rows = await tenantQuery((tx) => unembedded(tx, p.model));
    if (rows.length) await embedMemories(db, session, p, rows);
  } catch {
    // Search vectors are optional.
  }
  revalidatePath("/settings/ai/memory");
  return { result };
}
