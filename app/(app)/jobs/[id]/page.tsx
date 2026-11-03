import { AskAiButton } from "@/components/ai/assistant-panel";
import { UpcomingCard } from "@/components/calendar/upcoming-card";
import { upcomingFor } from "@/lib/calendar/events";
import {
  CalendarRange,
  Home,
  CircleDollarSign,
  FolderKanban,
  MapPin,
  Pencil,
  Phone,
  UserRound,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Timeline } from "@/components/crm/timeline";
import { FilesPanel } from "@/components/files/files-panel";
import { InsuranceCard } from "@/components/projects/insurance-card";
import { PhasesPanel } from "@/components/projects/phases-panel";
import { TasksPanel } from "@/components/projects/tasks-panel";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { money } from "@/lib/boards/deals";
import { timeline } from "@/lib/crm/activities";
import {
  CRM_EDITORS,
  CRM_NOTE_TAKERS,
  formatAddress,
  isUuid,
} from "@/lib/crm/shared";
import {
  ACCEPT,
  DOC_TYPE_OPTIONS,
  filesPanelData,
} from "@/lib/documents/vault";
import { profiles } from "@/lib/db/schema";
import { shortDate, telHref, todayISO } from "@/lib/format";
import {
  claimFields,
  claimFor,
  INSURANCE_LABELS,
} from "@/lib/projects/insurance";
import { getJob, JOB_LABELS, jobNo, phasesOf } from "@/lib/projects/jobs";
import { tasksFor } from "@/lib/projects/tasks";
import { cn } from "@/lib/utils";
import { asc, eq } from "drizzle-orm";

export const metadata = { title: "Job" };

export default async function JobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const job = await getJob(tx, id);
    if (!job) return null;
    const [phases, taskList, entries, files, people, upcoming, claim] =
      await Promise.all([
        phasesOf(tx, id),
        tasksFor(tx, { type: "job", id }),
        timeline(tx, { type: "job", id }),
        filesPanelData(tx, { type: "job", id }, [
          {
            subject: { type: "contact", id: job.contactId },
            from: job.contactName,
          },
        ]),
        tx
          .select({ id: profiles.id, fullName: profiles.fullName })
          .from(profiles)
          .where(eq(profiles.isActive, true))
          .orderBy(asc(profiles.fullName)),
        upcomingFor(tx, { type: "job", id }),
        job.paymentMethod === "insurance" ? claimFor(tx, job) : null,
      ]);
    return {
      job,
      phases,
      taskList,
      entries,
      files,
      people,
      upcoming,
      claim,
      session: s,
    };
  });
  if (!data) notFound();
  const {
    job: j,
    phases,
    taskList,
    entries,
    files,
    people,
    upcoming,
    claim,
    session,
  } = data;
  const canEdit = (CRM_EDITORS as readonly string[]).includes(session.role);
  const canNote = (CRM_NOTE_TAKERS as readonly string[]).includes(session.role);
  const address = formatAddress(j.siteAddress);
  const openByPhase = new Map<string, number>();
  for (const t of taskList)
    if (t.phaseId && t.status !== "done")
      openByPhase.set(t.phaseId, (openByPhase.get(t.phaseId) ?? 0) + 1);

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/jobs" className="hover:text-foreground hover:underline">
          Jobs
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            <span className="text-muted-foreground">{jobNo(j.jobNumber)}</span>{" "}
            {j.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={`/boards/${j.pipelineId}`}
              className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary hover:underline"
            >
              <FolderKanban className="size-3.5" aria-hidden /> {j.stageName}
            </Link>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 font-medium",
                j.status === "complete"
                  ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-300"
                  : j.status === "on_hold" || j.status === "cancelled"
                    ? "bg-muted text-muted-foreground"
                    : "bg-accent text-accent-foreground",
              )}
            >
              {JOB_LABELS[j.status]}
            </span>
            <span className="text-muted-foreground">
              {JOB_LABELS[j.type]} for{" "}
              <Link
                href={`/contacts/${j.contactId}`}
                className="font-medium text-foreground hover:underline"
              >
                {j.contactName}
              </Link>
            </span>
          </div>
        </div>
        {j.contactPhone && (
          <a
            href={telHref(j.contactPhone)}
            className={buttonVariants({ size: "lg" })}
          >
            <Phone /> Call client
          </a>
        )}
        <AskAiButton subject={{ type: "job", id }} label={`${jobNo(j.jobNumber)} ${j.name}`} />
        {canEdit && (
          <Link
            href={`/jobs/${id}/edit`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Pencil /> Edit
          </Link>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid h-fit min-w-0 gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 text-sm">
                <Row icon={MapPin} term="Job site">
                  {address ? (
                    <a
                      href={`https://maps.google.com/?q=${encodeURIComponent(address.replaceAll(" · ", ", "))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {address}
                    </a>
                  ) : null}
                </Row>
                <Row icon={Home} term="Neighborhood">
                  {j.neighborhood}
                </Row>
                {j.propertyId && (
                  <Row icon={Home} term="Property">
                    <Link
                      href={`/properties/${j.propertyId}`}
                      className="hover:underline"
                    >
                      All work at this property
                    </Link>
                  </Row>
                )}
                <Row icon={CircleDollarSign} term="Contract value">
                  {j.contractValue ? money(j.contractValue) : null}
                </Row>
                <Row icon={Wallet} term="How it's paid">
                  {j.paymentMethod ? INSURANCE_LABELS[j.paymentMethod] : null}
                </Row>
                <Row icon={Wallet} term="Budget">
                  {j.budget ? money(j.budget) : null}
                </Row>
                <Row icon={CalendarRange} term="Schedule">
                  {j.startDate || j.targetEndDate
                    ? `${shortDate(j.startDate) || "No start"} → ${shortDate(j.targetEndDate) || "no target"}${j.actualEndDate ? ` · finished ${shortDate(j.actualEndDate)}` : ""}`
                    : null}
                </Row>
                <Row icon={UserRound} term="Project manager">
                  {j.ownerName}
                </Row>
                {j.opportunityId && (
                  <Row icon={FolderKanban} term="From deal">
                    <Link
                      href={`/deals/${j.opportunityId}`}
                      className="hover:underline"
                    >
                      View the sale
                    </Link>
                  </Row>
                )}
              </dl>
              {j.description && (
                <p className="mt-5 border-t pt-4 text-sm whitespace-pre-wrap">
                  {j.description}
                </p>
              )}
            </CardContent>
          </Card>
          {claim && (
            <InsuranceCard claims={[{ ...claim, ...claimFields(j) }]} />
          )}
          <PhasesPanel
            jobId={id}
            phases={phases.map((p) => ({
              id: p.id,
              name: p.name,
              status: p.status,
              startDate: p.startDate,
              endDate: p.endDate,
              openTasks: openByPhase.get(p.id) ?? 0,
            }))}
            canWrite={canNote}
            canRemove={canEdit}
          />
        </div>
        <div className="grid h-fit min-w-0 gap-5">
          <UpcomingCard
            subject={`job:${id}`}
            events={upcoming}
            canWrite={canNote}
          />
          <TasksPanel
            subject={{ type: "job", id }}
            tasks={taskList}
            people={people}
            phases={phases.map((p) => ({ id: p.id, name: p.name }))}
            today={todayISO()}
            canWrite={canNote}
          />
          <FilesPanel
            subject={{ type: "job", id }}
            files={files}
            docTypes={DOC_TYPE_OPTIONS}
            accept={ACCEPT}
            canWrite={canNote}
          />
          <Timeline
            subject={{ type: "job", id }}
            entries={entries}
            meId={session.profileId}
            canWrite={canNote}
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
