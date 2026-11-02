import { FolderKanban, HardHat, List, Plus, Search } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { tenantQuery } from "@/lib/auth/session";
import { daysSince, ensureBoard, money } from "@/lib/boards/deals";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { shortDate } from "@/lib/format";
import {
  JOB_LABELS,
  JOB_STATUSES,
  jobNo,
  listJobs,
  type JobStatus,
} from "@/lib/projects/jobs";
import { cn } from "@/lib/utils";

export const metadata = { title: "Jobs" };
const PAGE = 50;
const FILTERS = ["active", ...JOB_STATUSES] as const;

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const status = (FILTERS as readonly string[]).includes(sp.status ?? "")
    ? (sp.status as JobStatus | "active")
    : sp.status === "all"
      ? undefined
      : "active";
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, boardId, canEdit } = await tenantQuery(async (tx, s) => ({
    rows: await listJobs(tx, {
      q,
      status,
      limit: PAGE + 1,
      offset: (page - 1) * PAGE,
    }),
    boardId: await ensureBoard(tx, s, "production"),
    canEdit: (CRM_EDITORS as readonly string[]).includes(s.role),
  }));
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);
  const now = Date.now();
  const href = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, status: status ?? "all", ...p }))
      if (v) u.set(k, String(v));
    return `/jobs?${u}`;
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">Jobs</h1>
          <p className="text-muted-foreground">
            Every project from sold to complete.
          </p>
        </div>
        <div
          className="flex rounded-lg border p-0.5"
          role="group"
          aria-label="View"
        >
          <span
            aria-current="page"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            <List className="size-4" /> List
          </span>
          <Link
            href={`/boards/${boardId}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium hover:bg-accent"
          >
            <FolderKanban className="size-4" /> Board
          </Link>
        </div>
        {canEdit && (
          <Link href="/jobs/new" className={buttonVariants({ size: "lg" })}>
            <Plus /> New job
          </Link>
        )}
      </div>

      <form action="/jobs" className="relative" role="search">
        {status && <input type="hidden" name="status" value={status} />}
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          defaultValue={q}
          placeholder="Search job number, name, client or address"
          aria-label="Search jobs"
          className="h-11 pl-9"
        />
      </form>

      <nav
        aria-label="Filter by status"
        className="flex gap-1.5 overflow-x-auto pb-1"
      >
        {[...FILTERS, "all" as const].map((f) => {
          const on = (status ?? "all") === f;
          return (
            <Link
              key={f}
              href={href({ status: f, page: undefined })}
              aria-current={on ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-sm",
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-accent",
              )}
            >
              {f === "active" ? "Active" : f === "all" ? "All" : JOB_LABELS[f]}
            </Link>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <Card className="grid place-items-center gap-3 p-10 text-center">
          <HardHat className="size-10 text-muted-foreground" aria-hidden />
          <p className="font-medium">
            {q || status !== "active"
              ? "No jobs match."
              : "No active jobs yet."}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Win a deal and press Create job, or start one here.
          </p>
          {canEdit && (
            <Link href="/jobs/new" className={buttonVariants()}>
              <Plus /> New job
            </Link>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="hidden bg-muted/50 text-left text-muted-foreground md:table-header-group">
              <tr>
                <th className="px-4 py-2.5 font-medium">Job</th>
                <th className="px-4 py-2.5 font-medium">Client</th>
                <th className="px-4 py-2.5 font-medium">Stage</th>
                <th className="px-4 py-2.5 text-right font-medium">
                  Days in stage
                </th>
                <th className="px-4 py-2.5 font-medium">Dates</th>
                <th className="px-4 py-2.5 text-right font-medium">Contract</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((j) => {
                const days = daysSince(j.stageEnteredAt, now);
                const live =
                  j.status !== "complete" && j.status !== "cancelled";
                return (
                  <tr
                    key={j.id}
                    className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-3 hover:bg-accent/50 md:table-row md:p-0"
                  >
                    <td className="min-w-0 md:px-4 md:py-3">
                      <Link
                        href={`/jobs/${j.id}`}
                        className="font-medium hover:underline"
                      >
                        <span className="text-muted-foreground">
                          {jobNo(j.jobNumber)}
                        </span>{" "}
                        {j.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {JOB_LABELS[j.type]}
                        {j.siteAddress.line1 &&
                          ` · ${j.siteAddress.line1}${j.siteAddress.city ? `, ${j.siteAddress.city}` : ""}`}
                      </p>
                    </td>
                    <td className="col-start-1 truncate text-muted-foreground md:px-4 md:py-3 md:text-foreground">
                      {j.contactName}
                    </td>
                    <td className="col-start-1 md:px-4 md:py-3">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {j.stageName}
                      </span>{" "}
                      <span className="text-xs text-muted-foreground md:hidden">
                        {live && `${days}d`}
                      </span>
                    </td>
                    <td className="hidden text-right tabular-nums md:table-cell md:px-4 md:py-3">
                      {live ? (
                        <span
                          className={cn(
                            days > 30
                              ? "font-semibold text-destructive"
                              : days > 14 &&
                                  "font-semibold text-amber-700 dark:text-amber-300",
                          )}
                        >
                          {days}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="hidden text-muted-foreground md:table-cell md:px-4 md:py-3">
                      {j.startDate || j.targetEndDate
                        ? `${shortDate(j.startDate) || "—"} → ${shortDate(j.targetEndDate) || "—"}`
                        : "—"}
                    </td>
                    <td className="col-start-2 row-start-1 text-right font-semibold tabular-nums md:px-4 md:py-3">
                      {j.contractValue ? money(j.contractValue) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {(page > 1 || more) && (
        <nav aria-label="Pages" className="flex justify-between">
          {page > 1 ? (
            <Link
              href={href({ page: page - 1 })}
              className={buttonVariants({ variant: "outline" })}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link
              href={href({ page: page + 1 })}
              className={buttonVariants({ variant: "outline" })}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
