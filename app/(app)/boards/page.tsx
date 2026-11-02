import { redirect } from "next/navigation";
import { tenantQuery } from "@/lib/auth/session";
import { ensureSalesBoard } from "@/lib/boards/deals";

export default async function BoardsPage() {
  const id = await tenantQuery((tx, s) => ensureSalesBoard(tx, s));
  redirect(`/boards/${id}`);
}
