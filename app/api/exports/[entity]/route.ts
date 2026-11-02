import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { exportCsv, EXPORTS, type ExportEntity } from "@/lib/data/export";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";
import { todayISO } from "@/lib/format";

// Downloads every record of one type as CSV. Owners and admins; each export is audited.
export async function GET(_: Request, { params }: { params: Promise<{ entity: string }> }) {
  const { entity } = await params;
  const session = await getSession();
  if (!session) return new NextResponse("Sign in again.", { status: 401 });
  if (session.role !== "owner" && session.role !== "admin") return new NextResponse("Only owners and admins can export.", { status: 403 });
  if (!(EXPORTS as readonly string[]).includes(entity)) return new NextResponse("Not found", { status: 404 });
  const { csv } = await withTenant(db, session, (tx) => exportCsv(tx, session, entity as ExportEntity));
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="magic-flow-${entity}-${todayISO()}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
