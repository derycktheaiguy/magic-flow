import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoardView } from "@/components/boards/board-view";
import { buttonVariants } from "@/components/ui/button";
import { tenantQuery } from "@/lib/auth/session";
import {
  daysSince,
  forecast,
  getBoard,
  listBoards,
  money,
} from "@/lib/boards/deals";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { jobBoardCards, jobNo } from "@/lib/projects/jobs";
import { cn } from "@/lib/utils";

export const metadata = { title: "Boards" };

export default async function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const board = await getBoard(tx, id);
    if (!board) return null;
    const jobsOnBoard =
      board.pipeline.kind === "production" ? await jobBoardCards(tx, id) : [];
    return {
      board,
      jobsOnBoard,
      boards: await listBoards(tx),
      canEdit: (CRM_EDITORS as readonly string[]).includes(s.role),
    };
  });
  if (!data) notFound();
  const { board, jobsOnBoard, boards, canEdit } = data;
  const production = board.pipeline.kind === "production";
  const f = forecast(board.cards);
  const now = Date.now();
  const openCount = board.cards.filter((c) => c.status === "open").length;
  const doneStages = new Set(
    board.stages.filter((s) => s.isWon || s.isLost).map((s) => s.id),
  );
  const activeJobs = jobsOnBoard.filter((j) => !doneStages.has(j.stageId));
  const cards = production
    ? jobsOnBoard.map((j) => ({
        id: j.id,
        stageId: j.stageId,
        title: `${jobNo(j.jobNumber)} ${j.name}`,
        href: `/jobs/${j.id}`,
        value: j.contractValue,
        subtitle: [j.contactName, j.siteAddress.city]
          .filter(Boolean)
          .join(" · "),
        ownerName: j.ownerName,
        days: daysSince(j.stageEnteredAt, now),
      }))
    : board.cards.map((c) => ({
        id: c.id,
        stageId: c.stageId,
        title: c.title,
        href: `/deals/${c.id}`,
        value: c.value,
        subtitle: c.contactName,
        ownerName: c.ownerName,
        days: daysSince(c.stageEnteredAt, now),
      }));

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {board.pipeline.name} board
          </h1>
          {boards.length > 1 && (
            <nav aria-label="Boards" className="flex flex-wrap gap-1.5">
              {boards.map((b) => (
                <Link
                  key={b.id}
                  href={`/boards/${b.id}`}
                  aria-current={b.id === id ? "page" : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm",
                    b.id === id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-accent",
                  )}
                >
                  {b.name}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {canEdit && (
          <Link
            href={production ? "/jobs/new" : `/deals/new?board=${id}`}
            className={buttonVariants({ size: "lg" })}
          >
            <Plus /> {production ? "New job" : "New deal"}
          </Link>
        )}
      </div>

      {production ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat term="Active jobs" value={String(activeJobs.length)} />
          <Stat
            term="Active contract value"
            value={money(
              activeJobs.reduce((a, j) => a + Number(j.contractValue ?? 0), 0),
            )}
          />
          <Stat
            term="Stuck over 14 days"
            value={String(
              activeJobs.filter((j) => daysSince(j.stageEnteredAt, now) > 14)
                .length,
            )}
            hint="Active jobs that have not moved stage in two weeks"
          />
        </dl>
      ) : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat term="Open deals" value={String(openCount)} />
          <Stat term="Open value" value={money(f.open)} />
          <Stat
            term="Forecast"
            value={money(f.weighted)}
            hint="Open value × each stage's win chance"
          />
          <Stat term="Won" value={money(f.won)} />
        </dl>
      )}

      <BoardView
        kind={production ? "production" : "sales"}
        stages={board.stages.map((s) => ({
          id: s.id,
          name: s.name,
          isWon: s.isWon,
          isLost: s.isLost,
          probabilityDefault: s.probabilityDefault,
        }))}
        cards={cards}
        canEdit={canEdit}
      />
    </div>
  );
}

function Stat({
  term,
  value,
  hint,
}: {
  term: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3" title={hint}>
      <dt className="text-sm text-muted-foreground">{term}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
