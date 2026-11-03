import { AskAiButton } from "@/components/ai/assistant-panel";
import { MemoryList } from "@/components/ai/memory-list";
import { PropertiesCard } from "@/components/properties/properties-card";
import { listMemories } from "@/lib/ai/memory";
import { listProperties } from "@/lib/properties/properties";
import { UpcomingCard } from "@/components/calendar/upcoming-card";
import { upcomingFor } from "@/lib/calendar/events";
import { asc, eq } from "drizzle-orm";
import {
  Building2,
  HardHat,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  UserRound,
  UsersRound,
  Megaphone,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StageBadge, TagList } from "@/components/crm/stage-badge";
import { Timeline } from "@/components/crm/timeline";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { dealsForContact, money } from "@/lib/boards/deals";
import { TasksPanel } from "@/components/projects/tasks-panel";
import { contactFormOptions } from "@/lib/crm/contacts";
import { todayISO } from "@/lib/format";
import { jobNo, jobsForContact } from "@/lib/projects/jobs";
import { tasksFor } from "@/lib/projects/tasks";
import { timeline } from "@/lib/crm/activities";
import { FilesPanel } from "@/components/files/files-panel";
import { InsuranceCard } from "@/components/projects/insurance-card";
import { claimsForContact } from "@/lib/projects/insurance";
import {
  ACCEPT,
  DOC_TYPE_OPTIONS,
  filesPanelData,
} from "@/lib/documents/vault";
import { getContact } from "@/lib/crm/contacts";
import {
  contactName,
  CRM_EDITORS,
  CRM_NOTE_TAKERS,
  formatAddress,
  isUuid,
  label,
} from "@/lib/crm/shared";
import { customFieldDefs } from "@/lib/db/schema";
import { telHref, timeAgo } from "@/lib/format";

export const metadata = { title: "Contact" };

export default async function ContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const contact = await getContact(tx, id);
    if (!contact) return null;
    return {
      contact,
      entries: await timeline(tx, { type: "contact", id }),
      deals: await dealsForContact(tx, id),
      files: await filesPanelData(tx, { type: "contact", id }),
      jobList: await jobsForContact(tx, id),
      claims: await claimsForContact(tx, id),
      propertyList: await listProperties(tx, { contactId: id }),
      memories: await listMemories(tx, { scope: "contact", subjectId: id, limit: 20 }),
      upcoming: await upcomingFor(tx, { type: "contact", id }),
      taskList: await tasksFor(tx, { type: "contact", id }),
      people: (await contactFormOptions(tx)).people,
      defs: await tx
        .select()
        .from(customFieldDefs)
        .where(eq(customFieldDefs.entity, "contact"))
        .orderBy(asc(customFieldDefs.position)),
      session: s,
    };
  });
  if (!data) notFound();
  const {
    contact: c,
    entries,
    deals,
    files,
    jobList,
    claims,
    propertyList,
    memories,
    taskList,
    people,
    upcoming,
    defs,
    session,
  } = data;
  const canNote = (CRM_NOTE_TAKERS as readonly string[]).includes(session.role);
  const name = contactName(c);
  const address = formatAddress(c.address);
  const custom = c.customFields as Record<string, unknown>;
  const shownCustom = defs.filter(
    (d) =>
      custom[d.key] != null &&
      custom[d.key] !== "" &&
      !(Array.isArray(custom[d.key]) && !(custom[d.key] as unknown[]).length),
  );
  const canEdit = (CRM_EDITORS as readonly string[]).includes(session.role);

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href="/contacts"
          className="hover:text-foreground hover:underline"
        >
          Contacts
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge stage={c.lifecycleStage} />
            <span className="text-sm text-muted-foreground">
              {label(c.type)} · from {label(c.source).toLowerCase()}
            </span>
            <TagList tags={c.tags} />
          </div>
        </div>
        {c.phone && (
          <a
            href={telHref(c.phone)}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Phone /> Call
          </a>
        )}
        {c.email && (
          <a
            href={`mailto:${c.email}`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Mail /> Email
          </a>
        )}
        {canEdit && (
          <Link
            href={`/jobs/new?contact=${id}`}
            className={buttonVariants({ size: "lg" })}
          >
            <HardHat /> Add job
          </Link>
        )}
        {canEdit && (
          <Link
            href={`/deals/new?contact=${id}`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Plus /> Add deal
          </Link>
        )}
        <AskAiButton subject={{ type: "contact", id }} label={name} />
        {canEdit && (
          <Link
            href={`/contacts/${id}/edit`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Pencil /> Edit
          </Link>
        )}
      </div>

      {c.standing !== "good" && (
        <div
          role="note"
          className={
            c.standing === "do_not_service"
              ? "flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
              : "flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
          }
        >
          <ShieldAlert
            className={
              c.standing === "do_not_service"
                ? "mt-0.5 size-5 shrink-0 text-destructive"
                : "mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300"
            }
            aria-hidden
          />
          <p>
            <span className="font-semibold">{label(c.standing)}.</span>{" "}
            {c.standingReason
              ? c.standingReason.replace(/([^.!?])$/, "$1.")
              : "No reason noted."}
            {c.standing === "do_not_service" &&
              " Left out of every marketing list."}
          </p>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid h-fit gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 text-sm">
                <Detail icon={Phone} term="Phone">
                  {c.phone ? (
                    <a href={telHref(c.phone)} className="hover:underline">
                      {c.phone}
                    </a>
                  ) : null}
                  {c.secondaryPhone && (
                    <span className="block text-muted-foreground">
                      {c.secondaryPhone}
                    </span>
                  )}
                </Detail>
                <Detail icon={Mail} term="Email">
                  {c.email ? (
                    <a
                      href={`mailto:${c.email}`}
                      className="break-all hover:underline"
                    >
                      {c.email}
                    </a>
                  ) : null}
                </Detail>
                <Detail icon={Building2} term="Company">
                  {c.companyId && c.companyName ? (
                    <Link
                      href={`/companies/${c.companyId}`}
                      className="hover:underline"
                    >
                      {c.companyName}
                    </Link>
                  ) : null}
                </Detail>
                <Detail icon={MapPin} term="Address">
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
                </Detail>
                {c.alternateContacts.length > 0 && (
                  <Detail icon={UsersRound} term="Other contact people">
                    <ul className="grid gap-3">
                      {c.alternateContacts.map((a, i) => (
                        <li key={i} className="grid gap-0.5">
                          <span className="font-medium">
                            {a.name}
                            {a.relationship && (
                              <span className="font-normal text-muted-foreground">
                                {" "}
                                · {a.relationship}
                              </span>
                            )}
                          </span>
                          {a.phone && (
                            <a
                              href={telHref(a.phone)}
                              className="w-fit hover:underline"
                            >
                              {a.phone}
                            </a>
                          )}
                          {a.email && (
                            <a
                              href={`mailto:${a.email}`}
                              className="w-fit break-all hover:underline"
                            >
                              {a.email}
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </Detail>
                )}
                <Detail icon={Megaphone} term="Marketing">
                  {`Email: ${label(c.emailConsent).toLowerCase()} · Texts: ${label(c.smsConsent).toLowerCase()}`}
                </Detail>
                <Detail icon={UserRound} term="Sales Rep">
                  {c.ownerName}
                </Detail>
                {shownCustom.map((d) => (
                  <div key={d.key} className="grid gap-0.5 pl-7">
                    <dt className="text-muted-foreground">{d.label}</dt>
                    <dd>{formatCustom(custom[d.key])}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-6 text-xs text-muted-foreground">
                Added {timeAgo(c.createdAt)}
                {c.lastActivityAt &&
                  ` · last activity ${timeAgo(c.lastActivityAt)}`}
              </p>
            </CardContent>
          </Card>
          {memories.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle>AI knows</CardTitle>
                {(session.role === "owner" || session.role === "admin") && (
                  <Link href="/settings/ai/memory" className="text-sm font-medium text-primary hover:underline">
                    All memory
                  </Link>
                )}
              </CardHeader>
              <CardContent className="pt-0">
                <p className="mb-1 text-xs text-muted-foreground">
                  Learned from notes. Mark anything wrong so the assistant stops using it.
                </p>
                <MemoryList items={memories} readOnly={!canNote} />
              </CardContent>
            </Card>
          )}
          <InsuranceCard claims={claims} showJob />
          <PropertiesCard
            items={propertyList}
            addHref={canEdit ? `/properties/new?contact=${id}` : undefined}
          />
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>Deals</CardTitle>
              {canEdit && (
                <Link
                  href={`/deals/new?contact=${id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Plus /> Add deal
                </Link>
              )}
            </CardHeader>
            <CardContent>
              {deals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No deals yet. Add one to put this client on the sales board.
                </p>
              ) : (
                <ul className="grid gap-2">
                  {deals.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/deals/${d.id}`}
                        className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {d.title}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {d.stageName}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums">
                          {money(d.value)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>Jobs</CardTitle>
              {canEdit && (
                <Link
                  href={`/jobs/new?contact=${id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Plus /> New job
                </Link>
              )}
            </CardHeader>
            <CardContent>
              {jobList.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No jobs yet. Win a deal and press Create job, or start one
                  here.
                </p>
              ) : (
                (() => {
                  const done = jobList.filter((jb) => jb.status === "complete" || jb.status === "cancelled");
                  const active = jobList.filter((jb) => !done.includes(jb));
                  const list = (rows: typeof jobList) => (
                    <ul className="grid gap-2">
                      {rows.map((jb) => (
                        <li key={jb.id}>
                          <Link
                            href={`/jobs/${jb.id}`}
                            className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">
                                <span className="text-muted-foreground">
                                  {jobNo(jb.jobNumber)}
                                </span>{" "}
                                {jb.name}
                              </span>
                              <span className="text-sm text-muted-foreground">
                                {jb.status === "cancelled" ? "Cancelled" : jb.stageName}
                              </span>
                            </span>
                            <span className="font-semibold tabular-nums">
                              {money(jb.contractValue)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  );
                  // Active work up front; finished jobs fold away so a long
                  // history doesn't push today's jobs off the screen.
                  return (
                    <div className="grid gap-4">
                      <section className="grid gap-2">
                        <h3 className="text-sm font-medium text-muted-foreground">
                          Active ({active.length})
                        </h3>
                        {active.length ? list(active) : (
                          <p className="text-sm text-muted-foreground">No active jobs.</p>
                        )}
                      </section>
                      {done.length > 0 && (
                        <details className="group grid gap-2">
                          <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
                            Completed ({done.length})
                          </summary>
                          <div className="mt-2">{list(done)}</div>
                        </details>
                      )}
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        </div>
        <div className="grid h-fit min-w-0 gap-5">
          <UpcomingCard
            subject={`contact:${id}`}
            events={upcoming}
            canWrite={canNote}
          />
          <TasksPanel
            subject={{ type: "contact", id }}
            tasks={taskList}
            people={people}
            today={todayISO()}
            canWrite={canNote}
          />
          <FilesPanel
            subject={{ type: "contact", id }}
            files={files}
            docTypes={DOC_TYPE_OPTIONS}
            accept={ACCEPT}
            canWrite={canNote}
          />
          <Timeline
            subject={{ type: "contact", id }}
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

function Detail({
  icon: Icon,
  term,
  children,
}: {
  icon: typeof Phone;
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
        <dd className="min-w-0">
          {children || <span className="text-muted-foreground">—</span>}
        </dd>
      </div>
    </div>
  );
}

const formatCustom = (v: unknown) =>
  Array.isArray(v)
    ? v.join(", ")
    : v === true
      ? "Yes"
      : v === false
        ? "No"
        : String(v);
