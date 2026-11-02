import { PropertiesCard } from "@/components/properties/properties-card";
import { listProperties } from "@/lib/properties/properties";
import { asc, eq } from "drizzle-orm";
import { Globe, MapPin, Pencil, Phone, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StageBadge, TagList } from "@/components/crm/stage-badge";
import { Timeline } from "@/components/crm/timeline";
import { FilesPanel } from "@/components/files/files-panel";
import {
  ACCEPT,
  DOC_TYPE_OPTIONS,
  filesPanelData,
} from "@/lib/documents/vault";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { timeline } from "@/lib/crm/activities";
import { getCompany } from "@/lib/crm/companies";
import { listContacts } from "@/lib/crm/contacts";
import {
  contactName,
  CRM_EDITORS,
  CRM_NOTE_TAKERS,
  formatAddress,
  isUuid,
  label,
} from "@/lib/crm/shared";
import { customFieldDefs } from "@/lib/db/schema";
import { telHref } from "@/lib/format";

export const metadata = { title: "Company" };

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const company = await getCompany(tx, id);
    if (!company) return null;
    return {
      company,
      people: await listContacts(tx, { companyId: id, limit: 200 }),
      entries: await timeline(tx, { type: "company", id }),
      files: await filesPanelData(tx, { type: "company", id }),
      propertyList: await listProperties(tx, { companyId: id }),
      defs: await tx
        .select()
        .from(customFieldDefs)
        .where(eq(customFieldDefs.entity, "company"))
        .orderBy(asc(customFieldDefs.position)),
      session: s,
    };
  });
  if (!data) notFound();
  const {
    company: c,
    people,
    entries,
    files,
    propertyList,
    defs,
    session,
  } = data;
  const address = formatAddress(c.address);
  const custom = c.customFields as Record<string, unknown>;
  const canEdit = (CRM_EDITORS as readonly string[]).includes(session.role);
  const website =
    c.website &&
    (c.website.includes("://") ? c.website : `https://${c.website}`);

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href="/companies"
          className="hover:text-foreground hover:underline"
        >
          Companies
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{c.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{label(c.type)}</Badge>
            {c.industry && (
              <span className="text-sm text-muted-foreground">
                {c.industry}
              </span>
            )}
            <TagList tags={c.tags} />
          </div>
        </div>
        {c.phone && (
          <a href={telHref(c.phone)} className={buttonVariants({ size: "lg" })}>
            <Phone /> Call
          </a>
        )}
        <Link
          href={`/assistant?about=company:${id}`}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <Sparkles /> Ask AI
        </Link>
        {canEdit && (
          <Link
            href={`/companies/${id}/edit`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Pencil /> Edit
          </Link>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid h-fit gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p className="flex gap-3">
                <Phone
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                {c.phone ? (
                  <a href={telHref(c.phone)} className="hover:underline">
                    {c.phone}
                  </a>
                ) : (
                  <span className="text-muted-foreground">No phone</span>
                )}
              </p>
              <p className="flex gap-3">
                <Globe
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                {website ? (
                  <a
                    href={website}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all hover:underline"
                  >
                    {c.website!.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  <span className="text-muted-foreground">No website</span>
                )}
              </p>
              <p className="flex gap-3">
                <MapPin
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                {address || (
                  <span className="text-muted-foreground">No address</span>
                )}
              </p>
              {defs
                .filter((d) => custom[d.key] != null && custom[d.key] !== "")
                .map((d) => (
                  <p key={d.key} className="grid gap-0.5 pl-7">
                    <span className="text-muted-foreground">{d.label}</span>
                    {Array.isArray(custom[d.key])
                      ? (custom[d.key] as string[]).join(", ")
                      : String(custom[d.key])}
                  </p>
                ))}
              {c.notes && (
                <p className="mt-2 border-t pt-3 whitespace-pre-wrap">
                  {c.notes}
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>People</CardTitle>
              {canEdit && (
                <Link
                  href={`/contacts/new?company=${id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Plus /> Add
                </Link>
              )}
            </CardHeader>
            <CardContent className="px-0">
              {people.length === 0 ? (
                <p className="px-6 text-sm text-muted-foreground">
                  No contacts at this company yet.
                </p>
              ) : (
                <ul className="divide-y">
                  {people.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/contacts/${p.id}`}
                        className="flex min-h-12 items-center gap-3 px-6 py-2 hover:bg-muted/60"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {contactName(p)}
                        </span>
                        <StageBadge stage={p.lifecycleStage} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="grid h-fit min-w-0 gap-5">
          <PropertiesCard items={propertyList} />
          <FilesPanel
            subject={{ type: "company", id }}
            files={files}
            docTypes={DOC_TYPE_OPTIONS}
            accept={ACCEPT}
            canWrite={(CRM_NOTE_TAKERS as readonly string[]).includes(
              session.role,
            )}
          />
          <Timeline
            subject={{ type: "company", id }}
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
