import { UpcomingCard } from "@/components/calendar/upcoming-card";
import { upcomingFor } from "@/lib/calendar/events";
import {
  CalendarClock,
  CircleX,
  Clock,
  Pencil,
  UserRound,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Timeline } from "@/components/crm/timeline";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { daysSince, getDeal, money } from "@/lib/boards/deals";
import { FilesPanel } from "@/components/files/files-panel";
import { CreateJobButton } from "@/components/projects/create-job-button";
import { TasksPanel } from "@/components/projects/tasks-panel";
import { profiles } from "@/lib/db/schema";
import { todayISO } from "@/lib/format";
import { JOB_LABELS, JOB_TYPES, jobForDeal, jobNo } from "@/lib/projects/jobs";
import { tasksFor } from "@/lib/projects/tasks";
import { asc, eq } from "drizzle-orm";
import { timeline } from "@/lib/crm/activities";
import {
  ACCEPT,
  DOC_TYPE_OPTIONS,
  filesPanelData,
} from "@/lib/documents/vault";
import { CRM_EDITORS, CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Deal" };

const STATUS = { open: "Open", won: "Won", lost: "Lost" } as const;

export default async function DealPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const deal = await getDeal(tx, id);
    if (!deal) return null;
    return {
      deal,
      entries: await timeline(tx, { type: "opportunity", id }),
      // The client's own files show here too, so the whole sales cycle is in one place.
      files: await filesPanelData(tx, { type: "opportunity", id }, [
        {
          subject: { type: "contact", id: deal.contactId },
          from: deal.contactName,
        },
      ]),
      job: await jobForDeal(tx, id),
      upcoming: await upcomingFor(tx, { type: "opportunity", id }),
      taskList: await tasksFor(tx, { type: "opportunity", id }),
      people: await tx
        .select({ id: profiles.id, fullName: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.isActive, true))
        .orderBy(asc(profiles.fullName)),
      session: s,
    };
  });
  if (!data) notFound();
  const {
    deal: d,
    entries,
    files,
    job,
    taskList,
    people,
    upcoming,
    session,
  } = data;
  const canEdit = (CRM_EDITORS as readonly string[]).includes(session.role);
  const prob = Number(d.probability ?? 0);

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href={`/boards/${d.pipelineId}`}
          className="hover:text-foreground hover:underline"
        >
          {d.pipelineName} board
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{d.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 font-medium",
                d.status === "won"
                  ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-300"
                  : d.status === "lost"
                    ? "bg-muted text-muted-foreground"
                    : "bg-primary/10 text-primary",
              )}
            >
              {d.stageName}
            </span>
            <span className="text-muted-foreground">
              {STATUS[d.status]} · for{" "}
              <Link
                href={`/contacts/${d.contactId}`}
                className="font-medium text-foreground hover:underline"
              >
                {d.contactName}
              </Link>
            </span>
          </div>
        </div>
        {job ? (
          <Link
            href={`/jobs/${job.id}`}
            className={buttonVariants({ size: "lg" })}
          >
            Open job {jobNo(job.jobNumber)}
          </Link>
        ) : (
          canEdit &&
          d.status === "won" && (
            <CreateJobButton
              dealId={id}
              types={JOB_TYPES.map((t) => ({ value: t, label: JOB_LABELS[t] }))}
            />
          )
        )}
        <Link
          href={`/assistant?about=opportunity:${id}`}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <Sparkles /> Ask AI
        </Link>
        {canEdit && (
          <Link
            href={`/deals/${id}/edit`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Pencil /> Edit
          </Link>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-3xl tabular-nums">
              {money(d.value)}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Forecast {money((Number(d.value ?? 0) * prob) / 100)} at {prob}%
              win chance
            </p>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm">
              <Row icon={CalendarClock} term="Expected to close">
                {d.expectedCloseDate
                  ? new Date(
                      `${d.expectedCloseDate}T12:00:00`,
                    ).toLocaleDateString("en-US", { dateStyle: "medium" })
                  : null}
              </Row>
              <Row icon={Clock} term="In this stage">
                {d.status === "open"
                  ? `${daysSince(d.stageEnteredAt)} days`
                  : d.closedAt
                    ? `Closed ${timeAgo(d.closedAt)}`
                    : null}
              </Row>
              <Row icon={UserRound} term="Owner">
                {d.ownerName}
              </Row>
              {d.lostReason && (
                <Row icon={CircleX} term="Lost reason">
                  {d.lostReason}
                </Row>
              )}
            </dl>
            <p className="mt-6 text-xs text-muted-foreground">
              Added {timeAgo(d.createdAt)}
            </p>
          </CardContent>
        </Card>
        <div className="grid h-fit min-w-0 gap-5">
          <UpcomingCard
            subject={`opportunity:${id}`}
            events={upcoming}
            canWrite={(CRM_NOTE_TAKERS as readonly string[]).includes(
              session.role,
            )}
          />
          <TasksPanel
            subject={{ type: "opportunity", id }}
            tasks={taskList}
            people={people}
            today={todayISO()}
            canWrite={(CRM_NOTE_TAKERS as readonly string[]).includes(
              session.role,
            )}
          />
          <FilesPanel
            subject={{ type: "opportunity", id }}
            files={files}
            docTypes={DOC_TYPE_OPTIONS}
            accept={ACCEPT}
            canWrite={(CRM_NOTE_TAKERS as readonly string[]).includes(
              session.role,
            )}
          />
          <Timeline
            subject={{ type: "opportunity", id }}
            entries={entries}
            meId={session.profileId}
            canWrite={(CRM_NOTE_TAKERS as readonly string[]).includes(
              session.role,
            )}
          />
        </div>
      </div>
    </div>
  );
}

function Row({
  icon: Icon,
  term,
  children,
}: {
  icon: typeof Pencil;
  term: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Icon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <div className="grid min-w-0 gap-0.5">
        <dt className="text-muted-foreground">{term}</dt>
        <dd>{children || <span className="text-muted-foreground">—</span>}</dd>
      </div>
    </div>
  );
}
