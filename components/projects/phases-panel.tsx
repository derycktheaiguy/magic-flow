"use client";

import { Check, Circle, CircleDot, Layers, Plus, X } from "lucide-react";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { addPhaseAction, removePhaseAction, setPhaseStatusAction } from "@/app/(app)/jobs/actions";
import { FieldError, SubmitButton } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native";
import { cn } from "@/lib/utils";

type Phase = { id: string; name: string; status: string; startDate: string | null; endDate: string | null; openTasks: number };
const ICON = { not_started: Circle, in_progress: CircleDot, done: Check } as const;
const short = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

export function PhasesPanel({ jobId, phases, canWrite, canRemove }: { jobId: string; phases: Phase[]; canWrite: boolean; canRemove: boolean }) {
  const [state, action] = useActionState(addPhaseAction.bind(null, jobId), undefined);
  const [adding, setAdding] = useState(false);
  const [optimistic, setStatus] = useOptimistic(phases, (s, m: { id: string; status: string }) => s.map((p) => (p.id === m.id ? { ...p, status: m.status } : p)));
  const [pending, start] = useTransition();
  const done = optimistic.filter((p) => p.status === "done").length;
  const pct = optimistic.length ? Math.round((done / optimistic.length) * 100) : 0;
  return (
    <Card>
      <CardHeader className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-4" aria-hidden /> Phases
            <span className="text-sm font-normal text-muted-foreground">
              {done} of {optimistic.length} done
            </span>
          </CardTitle>
          {canWrite && !adding && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus /> Add phase
            </Button>
          )}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Job progress">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      </CardHeader>
      <CardContent className="grid gap-2">
        {canWrite && adding && (
          <form action={action} className="flex flex-wrap items-start gap-2">
            <div className="grid min-w-48 flex-1 gap-1">
              <Input name="name" aria-label="Phase name" placeholder="Gutters, inspection…" autoFocus autoComplete="off" />
              <FieldError state={state} name="name" />
            </div>
            <SubmitButton pendingText="Adding…">Add</SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Done
            </Button>
          </form>
        )}
        {optimistic.length === 0 ? (
          <p className="text-sm text-muted-foreground">No phases yet.</p>
        ) : (
          <ol className="divide-y">
            {optimistic.map((p) => {
              const Icon = ICON[p.status as keyof typeof ICON] ?? Circle;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <Icon className={cn("size-5 shrink-0", p.status === "done" ? "text-emerald-600" : p.status === "in_progress" ? "text-primary" : "text-muted-foreground")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className={cn("font-medium", p.status === "done" && "text-muted-foreground")}>{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[p.startDate && `Started ${short(p.startDate)}`, p.endDate && `done ${short(p.endDate)}`, p.openTasks > 0 && `${p.openTasks} open ${p.openTasks === 1 ? "task" : "tasks"}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {canWrite ? (
                    <NativeSelect
                      aria-label={`Status of ${p.name}`}
                      value={p.status}
                      disabled={pending}
                      onChange={(e) => {
                        const status = e.target.value;
                        start(async () => {
                          setStatus({ id: p.id, status });
                          await setPhaseStatusAction(p.id, status);
                        });
                      }}
                      className="h-9 w-auto text-sm"
                    >
                      <option value="not_started">Not started</option>
                      <option value="in_progress">In progress</option>
                      <option value="done">Done</option>
                    </NativeSelect>
                  ) : (
                    <span className="text-sm text-muted-foreground">{p.status.replace("_", " ")}</span>
                  )}
                  {canRemove && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${p.name}`}
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`Remove the phase "${p.name}"? Its tasks stay on the job.`)) start(() => removePhaseAction(p.id));
                      }}
                    >
                      <X />
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
