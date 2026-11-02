import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoardView } from "@/components/boards/board-view";
import { buttonVariants } from "@/components/ui/button";
import { tenantQuery } from "@/lib/auth/session";
import { daysSince, forecast, getBoard, listBoards, money } from "@/lib/boards/deals";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { cn } from "@/lib/utils";

export const metadata = { title: "Boards" };

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const board = await getBoard(tx, id);
    return board && { board, boards: await listBoards(tx), canEdit: (CRM_EDITORS as readonly string[]).includes(s.role) };
  });
  if (!data) notFound();
  const { board, boards, canEdit } = data;
  const f = forecast(board.cards);
  const now = Date.now();
  const openCount = board.cards.filter((c) => c.status === "open").length;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{board.pipeline.name} board</h1>
          {boards.length > 1 && (
            <nav aria-label="Boards" className="flex flex-wrap gap-1.5">
              {boards.map((b) => (
                <Link
                  key={b.id}
                  href={`/boards/${b.id}`}
                  aria-current={b.id === id ? "page" : undefined}
                  className={cn("rounded-full border px-3 py-1 text-sm", b.id === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}
                >
                  {b.name}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {canEdit && (
          <Link href={`/deals/new?board=${id}`} className={buttonVariants({ size: "lg" })}>
            <Plus /> New deal
          </Link>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat term="Open deals" value={String(openCount)} />
        <Stat term="Open value" value={money(f.open)} />
        <Stat term="Forecast" value={money(f.weighted)} hint="Open value × each stage's win chance" />
        <Stat term="Won" value={money(f.won)} />
      </dl>

      <BoardView
        stages={board.stages.map((s) => ({ id: s.id, name: s.name, isWon: s.isWon, isLost: s.isLost, probabilityDefault: s.probabilityDefault }))}
        cards={board.cards.map((c) => ({
          id: c.id,
          stageId: c.stageId,
          title: c.title,
          value: c.value,
          contactName: c.contactName,
          ownerName: c.ownerName,
          days: daysSince(c.stageEnteredAt, now),
        }))}
        canEdit={canEdit}
      />
    </div>
  );
}

function Stat({ term, value, hint }: { term: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3" title={hint}>
      <dt className="text-sm text-muted-foreground">{term}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
