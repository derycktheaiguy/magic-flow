import { and, desc, eq, isNull, or } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { getDeal } from "@/lib/boards/deals";
import { getCompany } from "@/lib/crm/companies";
import { getContact } from "@/lib/crm/contacts";
import { getJob } from "@/lib/projects/jobs";
import { getProperty } from "@/lib/properties/properties";
import type { Subject } from "@/lib/crm/tags";
import { documents, profiles } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { storage } from "@/lib/storage";

export const DOC_TYPES = ["photo", "contract", "insurance", "estimate", "invoice", "blueprint", "permit", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_TYPE_LABELS: Record<DocType, string> = {
  photo: "Photo",
  contract: "Contract",
  insurance: "Insurance",
  estimate: "Estimate",
  invoice: "Invoice",
  blueprint: "Blueprint or plan",
  permit: "Permit",
  other: "Other",
};

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 20;

// What people attach on a job: photos, PDFs, office files, plans. Anything
// that could run in a browser (HTML, SVG, scripts) is refused.
const ALLOWED: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  dwg: "application/acad",
  dxf: "application/dxf",
  mp4: "video/mp4",
  mov: "video/quicktime",
  zip: "application/zip",
};
export const ACCEPT = Object.keys(ALLOWED)
  .map((e) => `.${e}`)
  .join(",");

// Types a browser can show safely in a tab; everything else downloads.
export const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf", "video/mp4", "video/quicktime"]);
export const isImage = (mime: string) => mime.startsWith("image/") && mime !== "image/heic" && mime !== "image/heif";

// The type comes from the extension, never from what the browser claims.
export function checkFile(name: string, size: number): { ok: true; mime: string } | { ok: false; error: string } {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const mime = ALLOWED[ext];
  if (!mime || !name.includes(".")) return { ok: false, error: `${name}: this file type is not allowed.` };
  if (size === 0) return { ok: false, error: `${name} is empty.` };
  if (size > MAX_FILE_BYTES) return { ok: false, error: `${name} is over 50 MB.` };
  return { ok: true, mime };
}

export const safeFileName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(-120) || "file";

// Only records that exist in this organization accept files.
export async function subjectExists(tx: Tx, s: Subject) {
  if (s.type === "contact") return !!(await getContact(tx, s.id));
  if (s.type === "company") return !!(await getCompany(tx, s.id));
  if (s.type === "opportunity") return !!(await getDeal(tx, s.id));
  if (s.type === "job") return !!(await getJob(tx, s.id));
  if (s.type === "property") return !!(await getProperty(tx, s.id));
  return false;
}

export async function addDocument(
  tx: Tx,
  ctx: TenantContext,
  subject: Subject,
  file: { name: string; bytes: Uint8Array; docType?: DocType },
) {
  const check = checkFile(file.name, file.bytes.byteLength);
  if (!check.ok) throw new Error(check.error);
  const fileName = safeFileName(file.name);
  const docType = file.docType ?? (check.mime.startsWith("image/") ? "photo" : "other");
  const id = crypto.randomUUID();
  const storageKey = `${ctx.organizationId}/${subject.type}/${subject.id}/${id}/${fileName}`;
  // Row first: if storage fails the transaction rolls back and nothing points at a missing file.
  await tx.insert(documents).values({
    id,
    organizationId: ctx.organizationId,
    subjectType: subject.type,
    subjectId: subject.id,
    storageKey,
    fileName,
    mimeType: check.mime,
    sizeBytes: file.bytes.byteLength,
    docType,
    uploadedBy: ctx.profileId,
  });
  const store = storage();
  await store.ensureReady();
  await store.put(storageKey, file.bytes, check.mime);
  await audit(tx, ctx, "document.upload", { type: "document", id }, { subject, fileName, size: file.bytes.byteLength });
  return id;
}

export async function listDocuments(tx: Tx, subjects: Subject[]) {
  if (!subjects.length) return [];
  return tx
    .select({
      id: documents.id,
      subjectType: documents.subjectType,
      subjectId: documents.subjectId,
      fileName: documents.fileName,
      title: documents.title,
      mimeType: documents.mimeType,
      sizeBytes: documents.sizeBytes,
      docType: documents.docType,
      createdAt: documents.createdAt,
      uploadedBy: documents.uploadedBy,
      uploaderName: profiles.fullName,
    })
    .from(documents)
    .leftJoin(profiles, eq(profiles.id, documents.uploadedBy))
    .where(
      and(
        isNull(documents.deletedAt),
        or(...subjects.map((s) => and(eq(documents.subjectType, s.type), eq(documents.subjectId, s.id)))),
      ),
    )
    .orderBy(desc(documents.createdAt))
    .limit(500);
}

export async function getDocument(tx: Tx, id: string) {
  const [row] = await tx.select().from(documents).where(and(eq(documents.id, id), isNull(documents.deletedAt)));
  return row ?? null;
}

export async function updateDocument(tx: Tx, ctx: TenantContext, id: string, patch: { docType?: DocType; title?: string | null }) {
  const rows = await tx
    .update(documents)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))
    .returning({ subjectType: documents.subjectType, subjectId: documents.subjectId });
  if (rows.length) await audit(tx, ctx, "document.update", { type: "document", id }, patch);
  return rows[0] ?? null;
}

// Moves a file to the trash. The stored object stays so it can be restored;
// a purge job removes old trash later.
export async function trashDocument(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(documents)
    .set({ deletedAt: new Date() })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))
    .returning({ subjectType: documents.subjectType, subjectId: documents.subjectId, fileName: documents.fileName });
  if (rows.length) await audit(tx, ctx, "document.trash", { type: "document", id }, { fileName: rows[0].fileName });
  return rows[0] ?? null;
}



// Props for the Files panel: plain values, newest first, with a label on files
// that come from a related record.
export async function filesPanelData(tx: Tx, own: Subject, related: { subject: Subject; from: string }[] = []) {
  const rows = await listDocuments(tx, [own, ...related.map((r) => r.subject)]);
  return rows.map((r) => ({
    id: r.id,
    fileName: r.fileName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    docType: r.docType,
    createdAt: r.createdAt.toISOString(),
    uploaderName: r.uploaderName,
    from: related.find((x) => x.subject.type === r.subjectType && x.subject.id === r.subjectId)?.from,
  }));
}

export const DOC_TYPE_OPTIONS = DOC_TYPES.map((value) => ({ value, label: DOC_TYPE_LABELS[value] }));
