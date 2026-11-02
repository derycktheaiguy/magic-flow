"use server";

import { revalidatePath } from "next/cache";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { DOC_TYPES, trashDocument, updateDocument, type DocType } from "@/lib/documents/vault";

const PATHS: Record<string, string> = { contact: "contacts", company: "companies", opportunity: "deals", job: "jobs", property: "properties" };
const refresh = (r: { subjectType: string; subjectId: string } | null) => {
  if (r) revalidatePath(`/${PATHS[r.subjectType] ?? "contacts"}/${r.subjectId}`);
};

export async function setDocTypeAction(id: string, docType: string) {
  if (!isUuid(id) || !(DOC_TYPES as readonly string[]).includes(docType)) return;
  refresh(await tenantQuery((tx, s) => updateDocument(tx, s, id, { docType: docType as DocType }), CRM_NOTE_TAKERS));
}

export async function trashDocumentAction(id: string) {
  if (!isUuid(id)) return;
  refresh(await tenantQuery((tx, s) => trashDocument(tx, s, id), CRM_NOTE_TAKERS));
}
