"use client";

import { Clock, GripVertical } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { moveDealAction } from "@/app/(app)/deals/actions";
import { moveJobAction } from "@/app/(app)/jobs/actions";
import { Button } from "@/components/ui/button";
import { NativeSelect, Textarea } from "@/components/ui/native";
import { cn } from "@/lib/utils";

export type BoardStage = { id: string; name: string; isWon: boolean; isLost: boolean; probabilityDefault: string };
export type BoardCard = {
  id: string;
  stageId: string;
  title: string;
  href: string;
  value: string | null;
  subtitle: string;
  ownerName: string | null;
  days: number;
};

const money = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);
const initials = (n: string) =>
  n
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

// The board. Cards drag between columns on a mouse; on phones and keyboards the
// stage picker on each card does the same move. Moves show at once and snap
// back if the server refuses.
export function BoardView({ kind, stages, cards, canEdit }: { kind: "sales" | "production"; stages: BoardStage[]; cards: BoardCard[]; canEdit: boolean }) {
  const [optimistic, applyMove] = useOptimistic(cards, (state, m: { id: string; stageId: string }) =>
    state.map((c) => (c.id === m.id ? { ...c, stageId: m.stageId, days: 0 } : c)),
  );
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [lostFor, setLostFor] = useState<{ id: string; stageId: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const dragging = useRef<string | null>(null);

  const move = (id: string, stageId: string, lostReason?: string) => {
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.stageId === stageId) return;
    setError(null);
    start(async () => {
      applyMove({ id, stageId });
      const r = kind === "production" ? await moveJobAction(id, stageId) : await moveDealAction(id, stageId, lostReason);
      if (!r.ok) setError(r.error);
    });
  };
  const request = (id: string, stageId: string) => {
    if (stages.find((s) => s.id === stageId)?.isLost) {
      setLostFor({ id, stageId });
      dialog.current?.showModal();
    } else move(id, stageId);
  };

  return (
    <>
      <p role="status" aria-live="polite" className={cn("rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive", !error && "sr-only")}>
        {error}
      </p>
      <div className="-mx-4 flex min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 md:snap-none">
        {stages.map((stage) => {
          const col = optimistic.filter((c) => c.stageId === stage.id);
          const total = col.reduce((a, c) => a + Number(c.value ?? 0), 0);
          return (
            <section
              key={stage.id}
              aria-label={`${stage.name}, ${col.length} ${kind === "production" ? (col.length === 1 ? "job" : "jobs") : col.length === 1 ? "deal" : "deals"}`}
              onDragOver={(e) => {
                if (!canEdit || !dragging.current) return;
                e.preventDefault();
                setOver(stage.id);
              }}
              onDragLeave={() => setOver((o) => (o === stage.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = dragging.current ?? e.dataTransfer.getData("text/plain");
                dragging.current = null;
                if (id) request(id, stage.id);
              }}
              className={cn(
                "flex w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-xl border bg-muted/40 sm:w-72",
                over === stage.id && "border-primary bg-primary/5 ring-2 ring-primary/30",
              )}
            >
              <header
                className={cn(
                  "flex items-baseline gap-2 rounded-t-xl border-b border-t-4 px-3 py-2.5",
                  stage.isWon ? "border-t-emerald-600" : stage.isLost ? "border-t-muted-foreground/40" : "border-t-primary",
                )}
              >
                <h2 className="truncate font-semibold">{stage.name}</h2>
                <span className="rounded-full bg-background px-2 text-xs font-medium tabular-nums">{col.length}</span>
                <span className="ml-auto text-sm text-muted-foreground tabular-nums">{money(total)}</span>
              </header>
              <ol className="grid min-h-24 content-start gap-2 p-2">
                {col.map((c) => (
                  <li
                    key={c.id}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      dragging.current = c.id;
                      e.dataTransfer.setData("text/plain", c.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      dragging.current = null;
                      setOver(null);
                    }}
                    className={cn("group relative grid gap-2 rounded-lg border bg-card p-3 shadow-xs", canEdit && "cursor-grab active:cursor-grabbing")}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Link href={c.href} className="font-medium leading-snug hover:underline">
                          {c.title}
                        </Link>
                        <p className="truncate text-sm text-muted-foreground">{c.subtitle}</p>
                      </div>
                      {canEdit && <GripVertical className="mt-0.5 hidden size-4 shrink-0 text-muted-foreground/60 md:block" aria-hidden />}
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold tabular-nums">{c.value ? money(Number(c.value)) : "No value"}</span>
                      {!stage.isWon && !stage.isLost && (
                        <span
                          title="Days in this stage"
                          className={cn(
                            "ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                            c.days > 30 ? "bg-destructive/15 text-destructive" : c.days > 14 ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-muted text-muted-foreground",
                          )}
                        >
                          <Clock className="size-3" aria-hidden />
                          {c.days}d
                        </span>
                      )}
                      {c.ownerName && (
                        <span
                          title={c.ownerName}
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary",
                            (stage.isWon || stage.isLost) && "ml-auto",
                          )}
                        >
                          {initials(c.ownerName)}
                        </span>
                      )}
                    </div>
                    {canEdit && (
                      <NativeSelect
                        aria-label={`Move ${c.title} to stage`}
                        value={c.stageId}
                        onChange={(e) => request(c.id, e.target.value)}
                        className="h-9 text-sm md:sr-only md:group-focus-within:not-sr-only"
                      >
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.id === c.stageId ? `Stage: ${s.name}` : `Move to ${s.name}`}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                  </li>
                ))}
                {col.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">{canEdit ? `Drop a ${kind === "production" ? "job" : "deal"} here` : `No ${kind === "production" ? "jobs" : "deals"}`}</li>}
              </ol>
            </section>
          );
        })}
      </div>

      <dialog
        ref={dialog}
        onClose={() => setLostFor(null)}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border bg-popover p-0 text-popover-foreground shadow-xl backdrop:bg-black/40"
      >
        <form
          method="dialog"
          className="grid gap-4 p-5"
          onSubmit={(e) => {
            const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
            if (lostFor && (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "lose") move(lostFor.id, lostFor.stageId, reason);
            e.currentTarget.reset();
          }}
        >
          <h2 className="text-lg font-semibold">Why was it lost?</h2>
          <p className="text-sm text-muted-foreground">A short reason helps you spot patterns later, like price, timing or another contractor.</p>
          <Textarea name="reason" rows={3} aria-label="Lost reason" placeholder="Went with a cheaper bid" />
          <div className="flex justify-end gap-2">
            <Button type="submit" variant="outline" value="cancel">
              Cancel
            </Button>
            <Button type="submit" value="lose">
              Mark lost
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
