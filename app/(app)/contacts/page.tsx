import { Building2, Plus, Search, Users } from "lucide-react";
import Link from "next/link";
import { StageBadge, TagList } from "@/components/crm/stage-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { tenantQuery } from "@/lib/auth/session";
import { listContacts, stageCounts } from "@/lib/crm/contacts";
import { contactName, CRM_EDITORS, label, LIFECYCLE_STAGES, type LifecycleStage } from "@/lib/crm/shared";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Contacts" };

const PAGE = 50;

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const stage = LIFECYCLE_STAGES.includes(sp.stage as LifecycleStage) ? (sp.stage as LifecycleStage) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const { rows, counts, canEdit } = await tenantQuery(async (tx, s) => ({
    rows: await listContacts(tx, { q, stage, limit: PAGE + 1, offset: (page - 1) * PAGE }),
    counts: Object.fromEntries((await stageCounts(tx)).map((c) => [c.stage, c.n])) as Record<string, number>,
    canEdit: (CRM_EDITORS as readonly string[]).includes(s.role),
  }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const more = rows.length > PAGE;
  const href = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, stage, ...p })) if (v) u.set(k, String(v));
    const s = u.toString();
    return s ? `/contacts?${s}` : "/contacts";
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">Contacts</h1>
          <p className="text-muted-foreground">
            {total} {total === 1 ? "person" : "people"}: leads, clients and past clients.
          </p>
        </div>
        <Link href="/companies" className={buttonVariants({ variant: "outline", size: "lg" })}>
          <Building2 /> Companies
        </Link>
        {canEdit && (
          <Link href="/contacts/new" className={buttonVariants({ size: "lg" })}>
            <Plus /> New contact
          </Link>
        )}
      </div>

      <form action="/contacts" className="relative" role="search">
        {stage && <input type="hidden" name="stage" value={stage} />}
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Search name, phone, email or company" aria-label="Search contacts" className="h-11 pl-9" />
      </form>

      <nav aria-label="Filter by stage" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {[undefined, ...LIFECYCLE_STAGES].map((s) => (
          <Link
            key={s ?? "all"}
            href={href({ stage: s, page: undefined })}
            aria-current={stage === s ? "page" : undefined}
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors hover:bg-muted",
              stage === s && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {s ? label(s) : "All"}
            <span className="tabular-nums opacity-70">{s ? (counts[s] ?? 0) : total}</span>
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card className="grid place-items-center gap-3 px-6 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
            <Users className="size-6" />
          </span>
          <p className="font-medium">{q || stage ? "No contacts match." : "No contacts yet."}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {q || stage ? "Try a different search or stage." : "Add your first lead or client. CSV import from your old CRM is coming next."}
          </p>
          {canEdit && !q && !stage && (
            <Link href="/contacts/new" className={buttonVariants()}>
              <Plus /> New contact
            </Link>
          )}
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {rows.slice(0, PAGE).map((c) => {
              const name = contactName(c);
              return (
                <li key={c.id}>
                  <Link href={`/contacts/${c.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 md:px-6">
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">
                      {name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium">{name}</span>
                        <span className="md:hidden">
                          <StageBadge stage={c.lifecycleStage} />
                        </span>
                      </span>
                      <span className="truncate text-sm text-muted-foreground">
                        {[c.companyName, c.phone, c.email].filter(Boolean).join(" · ") || label(c.type)}
                      </span>
                    </span>
                    <span className="hidden max-w-56 md:block">
                      <TagList tags={c.tags} />
                    </span>
                    <span className="hidden w-28 md:block">
                      <StageBadge stage={c.lifecycleStage} />
                    </span>
                    <span className="hidden w-28 text-right text-sm text-muted-foreground lg:block">{timeAgo(c.lastActivityAt) || "—"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {(page > 1 || more) && (
        <div className="flex justify-between gap-3">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className={buttonVariants({ variant: "outline" })}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={href({ page: page + 1 })} className={buttonVariants({ variant: "outline" })}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
