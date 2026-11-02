import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";
import { getDocument, INLINE_TYPES } from "@/lib/documents/vault";
import { storage } from "@/lib/storage";

// Streams a file after checking it belongs to the signed-in user's organization.
// Files never get public links, so access always goes through this check.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new NextResponse("Sign in again.", { status: 401 });
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });
  const doc = await withTenant(db, session, (tx) => getDocument(tx, id));
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const obj = await storage().get(doc.storageKey);
  if (!obj) return new NextResponse("The file is missing from storage.", { status: 410 });

  const download = req.nextUrl.searchParams.has("download") || !INLINE_TYPES.has(doc.mimeType);
  const encoded = encodeURIComponent(doc.fileName);
  return new NextResponse(obj.body, {
    headers: {
      "Content-Type": doc.mimeType,
      ...(obj.size != null && { "Content-Length": String(obj.size) }),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${doc.fileName.replace(/"/g, "")}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
      ...(doc.mimeType !== "application/pdf" && { "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}
