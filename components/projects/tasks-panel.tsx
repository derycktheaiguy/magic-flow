"use client";

import { ListChecks, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { addTaskAction, setTaskDoneAction, trashTaskAction } from "@/app/(app)/tasks/actions";
import { FieldError, SubmitButton } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native";
import { cn } from "@/lib/utils";

export type TaskItem = {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  assigneeName: string | null;
  phaseName: string | null;
  // Set on My Tasks, where each task links back to its record.
  href?: string;
  subjectLabel?: string;
};

const due = (d: string, today: string) => {
  const label = new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d < today ? `Overdue · ${label}` : d === today ? "Today" : label;
};

export function TaskRow({ t, today, canWrite }: { t: TaskItem; today: string; canWrite: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useOptimistic(t.status === "done");
  return (
    <li className={cn("flex items-start gap-3 py-3", done && "opacity-60")}>
      <input
        type="checkbox"
        checked={done}
        disabled={!canWrite || pending}
        onChange={(e) => {
          const next = e.target.checked;
          start(async () => {
            setDone(next);
            await setTaskDoneAction(t.id, next);
          });
        }}
        aria-label={`${done ? "Reopen" : "Complete"} ${t.title}`}
        className="mt-0.5 size-6 shrink-0 cursor-pointer accent-[var(--primary)]"
      />
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium break-words", done && "line-through")}>{t.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {t.dueDate && <span className={cn(!done && t.dueDate < today && "font-semibold text-destructive", !done && t.dueDate === today && "font-semibold text-foreground")}>{due(t.dueDate, today)}</span>}
          {(t.priority === "high" || t.priority === "urgent") && (
            <span className={cn("rounded px-1.5 py-0.5 font-semibold uppercase", t.priority === "urgent" ? "bg-destructive text-white" : "bg-destructive/15 text-destructive")}>{t.priority}</span>
          )}
          {t.phaseName && <span>{t.phaseName}</span>}
          {t.assigneeName && <span>{t.assigneeName}</span>}
          {t.href && (
            <Link href={t.href} className="font-medium text-primary hover:underline">
              {t.subjectLabel}
            </Link>
          )}
        </p>
      </div>
      {canWrite && !t.href && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${t.title}`}
          disabled={pending}
          onClick={() => {
            if (confirm(`Delete the task "${t.title}"?`)) start(() => trashTaskAction(t.id));
          }}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}

export function TasksPanel({
  subject,
  tasks,
  people,
  phases = [],
  today,
  canWrite,
}: {
  subject: { type: "contact" | "opportunity" | "job"; id: string };
  tasks: TaskItem[];
  people: { id: string; fullName: string }[];
  phases?: { id: string; name: string }[];
  today: string;
  canWrite: boolean;
}) {
  const [state, action] = useActionState(addTaskAction.bind(null, subject), undefined);
  const [open, setOpen] = useState(false);
  const openCount = tasks.filter((t) => t.status !== "done").length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="size-4" aria-hidden /> Tasks
          <span className="text-sm font-normal text-muted-foreground">{openCount} open</span>
        </CardTitle>
        {canWrite && !open && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            <Plus /> Add task
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-2">
        {canWrite && open && (
          <form action={action} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="task-title">Task</Label>
              <Input id="task-title" name="title" autoFocus autoComplete="off" placeholder="Order shingles, call the adjuster…" defaultValue={(state?.values?.title as string) ?? ""} />
              <FieldError state={state} name="title" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="task-due">Due</Label>
              <Input id="task-due" name="dueDate" type="date" defaultValue={(state?.values?.dueDate as string) ?? ""} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="task-who">Assigned to</Label>
              <NativeSelect id="task-who" name="assigneeId" defaultValue={(state?.values?.assigneeId as string) ?? ""}>
                <option value="">Me</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="task-priority">Priority</Label>
              <NativeSelect id="task-priority" name="priority" defaultValue={(state?.values?.priority as string) ?? "normal"}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </NativeSelect>
            </div>
            {phases.length > 0 ? (
              <div className="grid gap-2">
                <Label htmlFor="task-phase">Phase</Label>
                <NativeSelect id="task-phase" name="phaseId" defaultValue={(state?.values?.phaseId as string) ?? ""}>
                  <option value="">No phase</option>
                  {phases.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ) : (
              <input type="hidden" name="phaseId" value="" />
            )}
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <SubmitButton pendingText="Adding…">Add task</SubmitButton>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Done
              </Button>
              <span role="status" className={cn("text-sm", state?.error ? "font-medium text-destructive" : "text-muted-foreground")}>
                {state?.error ?? state?.ok}
              </span>
            </div>
          </form>
        )}
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tasks yet.</p>
        ) : (
          <ul className="divide-y">
            {tasks.map((t) => (
              <TaskRow key={t.id} t={t} today={today} canWrite={canWrite} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
