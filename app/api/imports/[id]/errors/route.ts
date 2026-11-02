import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { getImport } from "@/lib/data/contacts-import";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";
import { storage } from "@/lib/storage";

// The rows an import could not take, with the reason, ready to fix and re-upload.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session || (session.role !== "owner" && session.role !== "admin")) return new NextResponse("Not allowed", { status: 403 });
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });
  const job = await withTenant(db, session, (tx) => getImport(tx, id));
  if (!job?.errorReportKey) return new NextResponse("Not found", { status: 404 });
  const obj = await storage().get(job.errorReportKey);
  if (!obj) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(obj.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="import-problems-${job.fileName.replace(/[^\w.-]/g, "_")}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
