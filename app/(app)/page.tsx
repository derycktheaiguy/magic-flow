import { eq } from "drizzle-orm";
import { CalendarDays, FolderKanban, HardHat, ListChecks } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { ensureSalesBoard, forecast, getBoard, money } from "@/lib/boards/deals";
import { todayISO } from "@/lib/format";
import { listJobs } from "@/lib/projects/jobs";
import { bucket, myOpenTasks } from "@/lib/projects/tasks";
import { profiles } from "@/lib/db/schema";

export const metadata = { title: "Dashboard" };

const COMING = [
  { icon: CalendarDays, title: "Calendar", text: "Site visits, crews, inspections and deliveries." },
];

export default async function Dashboard() {
  const { name, role, boardId, sales, jobs, tasks } = await tenantQuery(async (tx, s) => {
    const [me] = await tx.select({ name: profiles.fullName }).from(profiles).where(eq(profiles.id, s.profileId));
    const boardId = await ensureSalesBoard(tx, s);
    const board = await getBoard(tx, boardId);
    const cards = board?.cards ?? [];
    const [activeJobs, myTasks] = await Promise.all([listJobs(tx, { status: "active", limit: 500 }), myOpenTasks(tx, s.profileId)]);
    const today = todayISO();
    return {
      name: me.name.split(" ")[0],
      role: s.role,
      boardId,
      sales: { ...forecast(cards), open: cards.filter((c) => c.status === "open").length, openValue: forecast(cards).open },
      jobs: { count: activeJobs.length, value: activeJobs.reduce((a, j) => a + Number(j.contractValue ?? 0), 0) },
      tasks: { open: myTasks.length, overdue: myTasks.filter((t) => bucket(t.dueDate, today) === "overdue").length, today: myTasks.filter((t) => bucket(t.dueDate, today) === "today").length },
    };
  });
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {name}</h1>
        <p className="text-muted-foreground">Your workspace is set up. Here is what comes next.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <span className="mb-2 grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
              <FolderKanban className="size-5" />
            </span>
            <CardTitle>Sales board</CardTitle>
            <CardDescription>
              {sales.open} open {sales.open === 1 ? "deal" : "deals"} worth {money(sales.openValue)}. Forecast {money(sales.weighted)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={`/boards/${boardId}`} className={buttonVariants({ size: "sm" })}>
              Open the board
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <span className="mb-2 grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
              <HardHat className="size-5" />
            </span>
            <CardTitle>Jobs</CardTitle>
            <CardDescription>
              {jobs.count} active {jobs.count === 1 ? "job" : "jobs"} worth {money(jobs.value)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/jobs" className={buttonVariants({ size: "sm" })}>
              Open jobs
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <span className="mb-2 grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
              <ListChecks className="size-5" />
            </span>
            <CardTitle>My tasks</CardTitle>
            <CardDescription>
              {tasks.open} open
              {tasks.overdue > 0 && <span className="font-semibold text-destructive"> · {tasks.overdue} overdue</span>}
              {tasks.today > 0 && ` · ${tasks.today} due today`}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/tasks" className={buttonVariants({ size: "sm" })}>
              Open my tasks
            </Link>
          </CardContent>
        </Card>
        {COMING.map(({ icon: Icon, title, text }) => (
          <Card key={title}>
            <CardHeader>
              <span className="mb-2 grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Icon className="size-5" />
              </span>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{text}</CardDescription>
            </CardHeader>
            <CardContent>
              <span className="text-sm font-medium text-muted-foreground">Arrives in Phase 1</span>
            </CardContent>
          </Card>
        ))}
      </div>
      {(role === "owner" || role === "admin") && (
        <Card>
          <CardHeader>
            <CardTitle>Make it yours</CardTitle>
            <CardDescription>Set your company details, pick a theme, add your team and your own fields.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link href="/settings/company" className={buttonVariants()}>Company and theme</Link>
            <Link href="/settings/users" className={buttonVariants({ variant: "outline" })}>Add your team</Link>
            <Link href="/settings/fields" className={buttonVariants({ variant: "outline" })}>Custom fields</Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
