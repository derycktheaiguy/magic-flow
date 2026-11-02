import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ImportError, MAX_IMPORT_BYTES, startImport } from "@/lib/data/contacts-import";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";

// Uploads a CSV to start an import. Owners and admins only.
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (session.role !== "owner" && session.role !== "admin") return NextResponse.json({ error: "Only owners and admins can import." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Pick a CSV file." }, { status: 400 });
  if (!/\.(csv|txt)$/i.test(file.name)) return NextResponse.json({ error: "Save the sheet as CSV first (File › Save as › CSV), then upload that." }, { status: 400 });
  if (file.size > MAX_IMPORT_BYTES) return NextResponse.json({ error: "That file is over 20 MB. Split it and import in parts." }, { status: 400 });
  try {
    const id = await withTenant(db, session, async (tx) => startImport(tx, session, file.name, new Uint8Array(await file.arrayBuffer())));
    return NextResponse.json({ id });
  } catch (e) {
    if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("import upload failed", (e as Error).message);
    return NextResponse.json({ error: "Could not save the file. Check that document storage is running." }, { status: 502 });
  }
}
