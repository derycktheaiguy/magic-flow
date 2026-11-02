import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant";
import { todayISO } from "@/lib/format";
import { exportAudience, getAudience } from "@/lib/marketing/audiences";

// A saved list as CSV for an email tool or a flyer mail merge. Owners, admins
// and managers; every export is audited.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new NextResponse("Sign in again.", { status: 401 });
  if (!["owner", "admin", "manager"].includes(session.role)) return new NextResponse("Ask an owner or manager to export this list.", { status: 403 });
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });
  const out = await withTenant(db, session, async (tx) => {
    const a = await getAudience(tx, id);
    return a && { name: a.name, csv: await exportAudience(tx, session, a) };
  });
  if (!out) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(out.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${out.name.replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-") || "list"}-${todayISO()}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
