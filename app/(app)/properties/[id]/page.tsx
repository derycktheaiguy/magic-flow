import {
  Building2,
  CalendarClock,
  KeyRound,
  MapPin,
  Pencil,
  Plus,
  Trees,
  UserRound,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Timeline } from "@/components/crm/timeline";
import { FilesPanel } from "@/components/files/files-panel";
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
import { shortDate } from "@/lib/format";
import { JOB_LABELS, jobNo } from "@/lib/projects/jobs";
import {
  getProperty,
  jobsAtProperty,
  PROPERTY_LABELS,
  propertyLabel,
} from "@/lib/properties/properties";

export const metadata = { title: "Property" };

export default async function PropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const p = await getProperty(tx, id);
    if (!p) return null;
    const work = await jobsAtProperty(tx, id);
    return {
      p,
      work,
      entries: await timeline(tx, { type: "property", id }),
      // Photos from every job here show with the property's own files.
      files: await filesPanelData(
        tx,
        { type: "property", id },
        work.map((j) => ({
          subject: { type: "job" as const, id: j.id },
          from: jobNo(j.jobNumber),
        })),
      ),
      session: s,
    };
  });
  if (!data) notFound();
  const { p, work, entries, files, session } = data;
  const canEdit = (CRM_EDITORS as readonly string[]).includes(session.role);
  const canNote = (CRM_NOTE_TAKERS as readonly string[]).includes(session.role);
  const address = formatAddress(p.address);
  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href={`/contacts/${p.contactId}`}
          className="hover:text-foreground hover:underline"
        >
          {p.ownerName}
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">
            {propertyLabel(p)}
          </h1>
          <p className="text-sm text-muted-foreground">
            {PROPERTY_LABELS[p.type]}
            {p.neighborhood && ` · ${p.neighborhood}`}
          </p>
        </div>
        {canEdit && (
          <Link
            href={`/jobs/new?property=${id}`}
            className={buttonVariants({ size: "lg" })}
          >
            <Plus /> New job here
          </Link>
        )}
        <Link
          href={`/assistant?about=property:${id}`}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <Sparkles /> Ask AI
        </Link>
        {canEdit && (
          <Link
            href={`/properties/${id}/edit`}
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
                <Row icon={MapPin} term="Address">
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
                <Row icon={UserRound} term="Owner or client">
                  <Link
                    href={`/contacts/${p.contactId}`}
                    className="hover:underline"
                  >
                    {p.ownerName}
                  </Link>
                </Row>
                {p.companyId && (
                  <Row icon={Building2} term="Company">
                    <Link
                      href={`/companies/${p.companyId}`}
                      className="hover:underline"
                    >
                      {p.companyName}
                    </Link>
                  </Row>
                )}
                <Row icon={Trees} term="Neighborhood">
                  {p.neighborhood}
                </Row>
                <Row icon={CalendarClock} term="Year built">
                  {p.yearBuilt ? String(p.yearBuilt) : null}
                </Row>
                <Row icon={KeyRound} term="Access">
                  {p.accessNotes}
                </Row>
              </dl>
              {p.notes && (
                <p className="mt-5 border-t pt-4 text-sm whitespace-pre-wrap">
                  {p.notes}
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Work at this property</CardTitle>
            </CardHeader>
            <CardContent>
              {work.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No jobs here yet.
                </p>
              ) : (
                <ul className="grid gap-2">
                  {work.map((j) => (
                    <li key={j.id}>
                      <Link
                        href={`/jobs/${j.id}`}
                        className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            <span className="text-muted-foreground">
                              {jobNo(j.jobNumber)}
                            </span>{" "}
                            {j.name}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {JOB_LABELS[j.type]} ·{" "}
                            {j.status === "complete"
                              ? `Finished ${shortDate(j.actualEndDate)}`
                              : j.stageName}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums">
                          {money(j.contractValue)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="grid h-fit min-w-0 gap-5">
          <FilesPanel
            subject={{ type: "property", id }}
            files={files}
            docTypes={DOC_TYPE_OPTIONS}
            accept={ACCEPT}
            canWrite={canNote}
          />
          <Timeline
            subject={{ type: "property", id }}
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
