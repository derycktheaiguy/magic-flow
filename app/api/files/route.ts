import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import type { Subject } from "@/lib/crm/tags";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";
import { addDocument, checkFile, DOC_TYPES, MAX_FILES_PER_UPLOAD, subjectExists, type DocType } from "@/lib/documents/vault";

const SUBJECTS = { contact: "contacts", company: "companies", opportunity: "deals", job: "jobs", property: "properties" } as const;

// Uploads one or more files to a contact, company or deal.
export async function POST(req: NextRequest) {
  // Same-origin only: the session cookie must not be usable from another site.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!(CRM_NOTE_TAKERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Your role cannot add files." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Upload failed. Try again." }, { status: 400 });
  const type = String(form.get("subjectType"));
  const id = String(form.get("subjectId"));
  if (!(type in SUBJECTS) || !isUuid(id)) return NextResponse.json({ error: "Unknown record." }, { status: 400 });
  const subject = { type, id } as Subject;
  const docTypeRaw = String(form.get("docType") ?? "");
  const docType = (DOC_TYPES as readonly string[]).includes(docTypeRaw) ? (docTypeRaw as DocType) : undefined;
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Pick at least one file." }, { status: 400 });
  if (files.length > MAX_FILES_PER_UPLOAD) return NextResponse.json({ error: `Up to ${MAX_FILES_PER_UPLOAD} files at a time.` }, { status: 400 });
  for (const f of files) {
    const c = checkFile(f.name, f.size);
    if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  }

  try {
    const ids = await withTenant(db, session, async (tx) => {
      if (!(await subjectExists(tx, subject))) return null;
      const out: string[] = [];
      for (const f of files) out.push(await addDocument(tx, session, subject, { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), docType }));
      return out;
    });
    if (!ids) return NextResponse.json({ error: "This record was removed." }, { status: 404 });
    revalidatePath(`/${SUBJECTS[type as keyof typeof SUBJECTS]}/${id}`);
    return NextResponse.json({ ids });
  } catch (e) {
    console.error("upload failed", (e as Error).message);
    return NextResponse.json({ error: "Could not save the file. Check that document storage is running." }, { status: 502 });
  }
}
