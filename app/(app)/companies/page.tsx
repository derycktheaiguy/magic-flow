import { Building2, Plus, Search, Users } from "lucide-react";
import Link from "next/link";
import { TagList } from "@/components/crm/stage-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { tenantQuery } from "@/lib/auth/session";
import { listCompanies } from "@/lib/crm/companies";
import { CRM_EDITORS, label } from "@/lib/crm/shared";

export const metadata = { title: "Companies" };

const PAGE = 50;

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, canEdit } = await tenantQuery(async (tx, s) => ({
    rows: await listCompanies(tx, { q, limit: PAGE + 1, offset: (page - 1) * PAGE }),
    canEdit: (CRM_EDITORS as readonly string[]).includes(s.role),
  }));
  const more = rows.length > PAGE;
  const href = (p: number) => `/companies?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">Companies</h1>
          <p className="text-muted-foreground">Clients, subcontractors, suppliers and insurance carriers.</p>
        </div>
        <Link href="/contacts" className={buttonVariants({ variant: "outline", size: "lg" })}>
          <Users /> Contacts
        </Link>
        {canEdit && (
          <Link href="/companies/new" className={buttonVariants({ size: "lg" })}>
            <Plus /> New company
          </Link>
        )}
      </div>

      <form action="/companies" className="relative" role="search">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Search name, website or trade" aria-label="Search companies" className="h-11 pl-9" />
      </form>

      {rows.length === 0 ? (
        <Card className="grid place-items-center gap-3 px-6 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
            <Building2 className="size-6" />
          </span>
          <p className="font-medium">{q ? "No companies match." : "No companies yet."}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {q ? "Try a different search." : "Add the businesses you work with: commercial clients, subs, suppliers and carriers."}
          </p>
          {canEdit && !q && (
            <Link href="/companies/new" className={buttonVariants()}>
              <Plus /> New company
            </Link>
          )}
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {rows.slice(0, PAGE).map((c) => (
              <li key={c.id}>
                <Link href={`/companies/${c.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 md:px-6">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                    <Building2 className="size-5" />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {[c.phone, c.website?.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ") || "—"}
                    </span>
                  </span>
                  <span className="hidden max-w-56 md:block">
                    <TagList tags={c.tags} />
                  </span>
                  <Badge variant="secondary" className="hidden sm:inline-flex">
                    {label(c.type)}
                  </Badge>
                  <span className="w-24 text-right text-sm text-muted-foreground tabular-nums">
                    {c.contactCount} {c.contactCount === 1 ? "contact" : "contacts"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(page > 1 || more) && (
        <div className="flex justify-between gap-3">
          {page > 1 ? (
            <Link href={href(page - 1)} className={buttonVariants({ variant: "outline" })}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={href(page + 1)} className={buttonVariants({ variant: "outline" })}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
