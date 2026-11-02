import { ListChecks } from "lucide-react";
import { TaskRow, type TaskItem } from "@/components/projects/tasks-panel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_NOTE_TAKERS } from "@/lib/crm/shared";
import { todayISO } from "@/lib/format";
import { bucket, myOpenTasks } from "@/lib/projects/tasks";
import { cn } from "@/lib/utils";

export const metadata = { title: "My tasks" };

const GROUPS = [
  { key: "overdue", title: "Overdue" },
  { key: "today", title: "Today" },
  { key: "week", title: "Next 7 days" },
  { key: "later", title: "Later and no date" },
] as const;
const PATHS: Record<string, string> = { contact: "contacts", opportunity: "deals", job: "jobs" };

export default async function TasksPage() {
  const today = todayISO();
  const { rows, canWrite } = await tenantQuery(async (tx, s) => ({
    rows: await myOpenTasks(tx, s.profileId),
    canWrite: (CRM_NOTE_TAKERS as readonly string[]).includes(s.role),
  }));
  const items: (TaskItem & { group: string })[] = rows.map((t) => ({
    ...t,
    href: `/${PATHS[t.subjectType]}/${t.subjectId}`,
    group: bucket(t.dueDate, today),
  }));
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My tasks</h1>
        <p className="text-muted-foreground">
          {items.length} open. Add tasks from any client, deal or job.
        </p>
      </div>
      {items.length === 0 ? (
        <Card className="grid place-items-center gap-3 p-10 text-center">
          <ListChecks className="size-10 text-muted-foreground" aria-hidden />
          <p className="font-medium">Nothing on your list.</p>
          <p className="max-w-sm text-sm text-muted-foreground">Tasks assigned to you show up here, grouped by when they are due.</p>
        </Card>
      ) : (
        GROUPS.map((g) => {
          const list = items.filter((t) => t.group === g.key);
          if (!list.length) return null;
          return (
            <Card key={g.key} className={cn(g.key === "overdue" && "border-destructive/40")}>
              <CardHeader>
                <CardTitle className={cn("flex items-center gap-2", g.key === "overdue" && "text-destructive")}>
                  {g.title} <span className="text-sm font-normal text-muted-foreground">{list.length}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {list.map((t) => (
                    <TaskRow key={t.id} t={t} today={today} canWrite={canWrite} />
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
