import { asc, eq } from "drizzle-orm";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/app/form-bits";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native";
import { tenantQuery } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { CONTACT_TARGETS, previewImport } from "@/lib/data/contacts-import";
import { customFieldDefs } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { RunButton, UndoButton } from "../../data-forms";
import { saveMappingAction } from "../../actions";

export const metadata = { title: "Import" };

const MATCH = [
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "name_address", label: "Name and street" },
];

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const p = await previewImport(tx, id);
    return p && { ...p, defs: await tx.select({ key: customFieldDefs.key, label: customFieldDefs.label }).from(customFieldDefs).where(eq(customFieldDefs.entity, "contact")).orderBy(asc(customFieldDefs.position)) };
  }, ["owner", "admin"]);
  if (!data) notFound();
  const { job, plans, counts, sample, defs } = data;
  const open = job.status === "uploaded" || job.status === "mapped";
  const problems = plans.filter((p) => p.action === "error" || (p.action === "skip" && p.reason?.startsWith("Same person")));

  if (!open)
    return (
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {job.status === "done" ? <CheckCircle2 className="size-5 text-emerald-600" /> : null}
              {job.status === "done" ? "Imported" : job.status === "rolled_back" ? "Import undone" : "Import"}: {job.fileName}
            </CardTitle>
            <CardDescription>
              {job.rowsCreated} added · {job.rowsUpdated} updated · {job.rowsSkipped} skipped · {job.rowsFailed} with problems
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link href="/contacts" className={buttonVariants()}>
              See contacts
            </Link>
            {job.errorReportKey && (
              <a href={`/api/imports/${id}/errors`} className={buttonVariants({ variant: "outline" })}>
                <Download /> Rows with problems
              </a>
            )}
            {job.status === "done" && <UndoButton id={id} created={job.rowsCreated} />}
            <Link href="/settings/data" className={buttonVariants({ variant: "ghost" })}>
              Back to Data
            </Link>
          </CardContent>
        </Card>
      </div>
    );

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/settings/data" className="text-sm text-muted-foreground hover:underline">
          Data
        </Link>
        <h2 className="text-xl font-semibold">Import {job.fileName}</h2>
        <p className="text-sm text-muted-foreground">{job.rowsTotal.toLocaleString()} rows. Nothing is saved until you press Import.</p>
      </div>

      <form action={saveMappingAction.bind(null, id)} className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>1. Match the columns</CardTitle>
            <CardDescription>We matched what we could. Change any that are wrong; leave a column on &quot;Don&apos;t import&quot; to skip it.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {job.headers.map((h) => {
                const examples = sample.map((r) => r[h]).filter(Boolean).slice(0, 3);
                const current = job.mapping[h] ?? "";
                return (
                  <li key={h} className="grid gap-2 px-6 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                    <div className="min-w-0">
                      <p className="font-medium">{h}</p>
                      <p className="truncate text-xs text-muted-foreground">{examples.length ? examples.join(" · ") : "Empty in the first rows"}</p>
                    </div>
                    <NativeSelect name={`col:${h}`} defaultValue={current} aria-label={`Import ${h} as`} className={cn(!current && "text-muted-foreground")}>
                      <option value="">Don&apos;t import</option>
                      {CONTACT_TARGETS.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                      {defs.length > 0 && (
                        <optgroup label="Your custom fields">
                          {defs.map((d) => (
                            <option key={d.key} value={`cf:${d.key}`}>
                              {d.label}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </NativeSelect>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Duplicates</CardTitle>
            <CardDescription>How to tell a row is someone already in Magic Flow, and what to do with them.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <fieldset className="flex flex-wrap gap-2">
              <legend className="mb-2 text-sm font-medium">Same person when these match</legend>
              {MATCH.map((m) => (
                <label key={m.key} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                  <input type="checkbox" name="match" value={m.key} defaultChecked={job.dedupeRule.match.includes(m.key)} className="size-4 accent-[var(--primary)]" />
                  {m.label}
                </label>
              ))}
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">When someone is already here</legend>
              {[
                ["skip", "Skip them (safest)"],
                ["update", "Fill in what the file adds (never blanks out existing details)"],
                ["create", "Add them again as a new contact"],
              ].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="action" value={v} defaultChecked={job.dedupeRule.action === v} className="size-4 accent-[var(--primary)]" />
                  {l}
                </label>
              ))}
            </fieldset>
            <div>
              <SubmitButton pendingText="Checking…">Check the file again</SubmitButton>
            </div>
          </CardContent>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>3. Preview</CardTitle>
          <CardDescription>What will happen with the matching above.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["New contacts", counts.create],
              ["Updated", counts.update],
              ["Skipped", counts.skip],
              ["Problems", counts.error],
            ].map(([t, n]) => (
              <div key={t} className={cn("rounded-xl border px-4 py-3", t === "Problems" && Number(n) > 0 && "border-destructive/40 bg-destructive/5")}>
                <dt className="text-sm text-muted-foreground">{t}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{Number(n).toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          {problems.length > 0 && (
            <div className="grid gap-2">
              <p className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className="size-4 text-amber-600" /> Rows to look at
              </p>
              <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
                {problems.slice(0, 100).map((p) => (
                  <li key={p.line} className="flex gap-3 px-3 py-2">
                    <span className="w-14 shrink-0 text-muted-foreground tabular-nums">Row {p.line}</span>
                    <span className="min-w-0 flex-1 truncate">{[p.values.firstName, p.values.lastName].filter(Boolean).join(" ") || "—"}</span>
                    <span className={cn("shrink-0", p.action === "error" ? "text-destructive" : "text-muted-foreground")}>{p.reason}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Rows with problems are left out. After the import you can download them with the reason, fix them, and upload again.</p>
            </div>
          )}
          {plans.some((p) => p.action === "create") && (
            <div className="grid gap-2">
              <p className="text-sm font-medium">First new contacts</p>
              <ul className="divide-y rounded-lg border text-sm">
                {plans
                  .filter((p) => p.action === "create")
                  .slice(0, 5)
                  .map((p) => (
                    <li key={p.line} className="grid gap-0.5 px-3 py-2 sm:grid-cols-3">
                      <span className="font-medium">{[p.values.firstName, p.values.lastName].filter(Boolean).join(" ")}</span>
                      <span className="truncate text-muted-foreground">{[p.values.phone, p.values.email].filter(Boolean).join(" · ") || "No phone or email"}</span>
                      <span className="truncate text-muted-foreground">{[p.values.address.line1, p.values.address.city].filter(Boolean).join(", ")}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <RunButton id={id} count={counts.create + counts.update} />
        </CardContent>
      </Card>
    </div>
  );
}
