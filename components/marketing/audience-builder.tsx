"use client";

import { Download, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  previewAudienceAction,
  saveAudienceAction,
  trashAudienceAction,
} from "@/app/(app)/marketing/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AudienceFilters } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };
type Preview = {
  count: number;
  matched: number;
  leftOut: { doNotService: number; watch: number; unsubscribed: number };
  people: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    lastJob: string | null;
    jobsDone: string[];
  }[];
};

function Chips({
  legend,
  options,
  value,
  onChange,
  tone,
}: {
  legend: string;
  options: Option[];
  value: string[] | undefined;
  onChange: (v: string[]) => void;
  tone?: "no";
}) {
  const set = new Set(value ?? []);
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = set.has(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = new Set(set);
                if (on) next.delete(o.value);
                else next.add(o.value);
                onChange([...next]);
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm",
                on
                  ? tone === "no"
                    ? "border-destructive bg-destructive/10 text-destructive"
                    : "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-accent",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const csvList = (v: string) =>
  v
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export function AudienceBuilder({
  id,
  initial,
  options,
  canExport,
}: {
  id?: string;
  initial: { name: string; description: string; filters: AudienceFilters };
  options: {
    types: Option[];
    stages: Option[];
    sources: Option[];
    jobTypes: Option[];
    channels: Option[];
    propertyTypes: Option[];
  };
  canExport: boolean;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [f, setF] = useState<AudienceFilters>(initial.filters);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startPreview] = useTransition();
  const [saving, startSave] = useTransition();
  const set = (patch: Partial<AudienceFilters>) =>
    setF((cur) => ({ ...cur, ...patch }));
  const dirty =
    JSON.stringify(f) !== JSON.stringify(initial.filters) ||
    name !== initial.name ||
    description !== initial.description;

  // Live count as filters change.
  useEffect(() => {
    const t = setTimeout(
      () =>
        startPreview(async () => {
          const r = await previewAudienceAction(f);
          if ("error" in r && r.error) setError(r.error);
          else if ("preview" in r && r.preview) {
            setError(null);
            setPreview(r.preview);
          }
        }),
      250,
    );
    return () => clearTimeout(t);
  }, [f]);

  const num = (v: string) =>
    v === "" ? undefined : Math.max(0, Math.min(600, Math.round(Number(v))));

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="grid h-fit min-w-0 gap-5">
        <Card>
          <CardContent className="grid gap-4 pt-6">
            <div className="grid gap-2">
              <Label htmlFor="aud-name">List name</Label>
              <Input
                id="aud-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Roof clients for the gutter special"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="aud-desc">What it&apos;s for</Label>
              <Input
                id="aud-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Spring gutter guard offer"
              />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Work they&apos;ve had done</CardTitle>
            <CardDescription>
              The repeat-business filter: who had one job finished, and which
              work they haven&apos;t had yet.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Chips
              legend="Had this done (any of these)"
              options={options.jobTypes}
              value={f.jobTypesDone}
              onChange={(v) => set({ jobTypesDone: v })}
            />
            <Chips
              legend="Has NOT had this done"
              options={options.jobTypes}
              value={f.jobTypesNotDone}
              onChange={(v) => set({ jobTypesNotDone: v })}
              tone="no"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="min">
                  Last job finished at least … months ago
                </Label>
                <Input
                  id="min"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={f.lastJobMonthsMin ?? ""}
                  onChange={(e) =>
                    set({ lastJobMonthsMin: num(e.target.value) })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="max">and at most … months ago</Label>
                <Input
                  id="max"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={f.lastJobMonthsMax ?? ""}
                  onChange={(e) =>
                    set({ lastJobMonthsMax: num(e.target.value) })
                  }
                />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Who they are</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Chips
              legend="Type"
              options={options.types}
              value={f.types}
              onChange={(v) => set({ types: v })}
            />
            <Chips
              legend="Stage"
              options={options.stages}
              value={f.stages}
              onChange={(v) => set({ stages: v })}
            />
            <Chips
              legend="Lead source"
              options={options.sources}
              value={f.sources}
              onChange={(v) => set({ sources: v })}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="tags">Tags (any)</Label>
                <Input
                  id="tags"
                  defaultValue={(f.tagsAny ?? []).join(", ")}
                  onBlur={(e) => set({ tagsAny: csvList(e.target.value) })}
                  placeholder="storm, referral"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cities">Cities</Label>
                <Input
                  id="cities"
                  defaultValue={(f.cities ?? []).join(", ")}
                  onBlur={(e) => set({ cities: csvList(e.target.value) })}
                  placeholder="Moore, Norman"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="zips">ZIP codes</Label>
                <Input
                  id="zips"
                  defaultValue={(f.zips ?? []).join(", ")}
                  onBlur={(e) => set({ zips: csvList(e.target.value) })}
                  placeholder="73160, 73069"
                  inputMode="numeric"
                />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Where and what kind of property</CardTitle>
            <CardDescription>Matches where they live or any property they own, so a landlord who lives across town still gets your neighborhood special.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="grid gap-2">
              <Label htmlFor="hoods">Neighborhoods or subdivisions</Label>
              <Input id="hoods" defaultValue={(f.neighborhoods ?? []).join(", ")} onBlur={(e) => set({ neighborhoods: csvList(e.target.value) })} placeholder="Westwood, Brookhaven" />
            </div>
            <Chips legend="Property type" options={options.propertyTypes} value={f.propertyTypes} onChange={(v) => set({ propertyTypes: v })} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>How you&apos;ll reach them</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {options.channels.map((c) => (
              <label key={c.value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="channel"
                  checked={(f.channel ?? "any") === c.value}
                  onChange={() =>
                    set({ channel: c.value as AudienceFilters["channel"] })
                  }
                  className="size-4 accent-[var(--primary)]"
                />
                {c.label}
              </label>
            ))}
            <label className="mt-2 flex items-center gap-2 border-t pt-3 text-sm">
              <input
                type="checkbox"
                checked={!!f.includeWatch}
                onChange={(e) => set({ includeWatch: e.target.checked })}
                className="size-4 accent-[var(--primary)]"
              />
              Include clients marked &quot;be careful&quot;
            </label>
            <p className="text-xs text-muted-foreground">
              Clients marked &quot;do not serve&quot; are never included.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="order-first grid h-fit min-w-0 gap-5 lg:sticky lg:top-6 lg:order-none">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-5" aria-hidden />
              <span
                className={cn("text-3xl tabular-nums", loading && "opacity-50")}
              >
                {preview ? preview.count.toLocaleString() : "…"}
              </span>
              <span className="text-base font-normal text-muted-foreground">
                people
              </span>
            </CardTitle>
            {preview &&
              preview.leftOut.doNotService +
                preview.leftOut.watch +
                preview.leftOut.unsubscribed >
                0 && (
                <CardDescription>
                  Left out:{" "}
                  {[
                    preview.leftOut.doNotService &&
                      `${preview.leftOut.doNotService} do not serve`,
                    preview.leftOut.watch &&
                      `${preview.leftOut.watch} be careful`,
                    preview.leftOut.unsubscribed &&
                      `${preview.leftOut.unsubscribed} unsubscribed`,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </CardDescription>
              )}
          </CardHeader>
          <CardContent className="grid gap-3">
            {error && (
              <p className="text-sm font-medium text-destructive">{error}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={saving || !name.trim()}
                onClick={() =>
                  startSave(async () => {
                    const r = await saveAudienceAction({
                      id,
                      name,
                      description,
                      filters: f,
                    });
                    if (r?.error) setError(r.error);
                  })
                }
              >
                {saving
                  ? "Saving…"
                  : id
                    ? dirty
                      ? "Save changes"
                      : "Saved"
                    : "Save list"}
              </Button>
              {id && canExport && !dirty && (
                <a
                  href={`/api/audiences/${id}/export`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  <Download /> Download CSV
                </a>
              )}
              {id && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this list? The people in it are not affected.",
                      )
                    )
                      startSave(() => trashAudienceAction(id));
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              )}
            </div>
            {preview && preview.people.length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {preview.people.map((p) => (
                  <li key={p.id} className="grid gap-0.5 px-3 py-2">
                    <Link
                      href={`/contacts/${p.id}`}
                      className="font-medium hover:underline"
                    >
                      {p.name}
                    </Link>
                    <span className="truncate text-xs text-muted-foreground">
                      {[
                        p.email ?? p.phone,
                        p.city,
                        p.jobsDone.length
                          ? `Done: ${p.jobsDone.join(", ")}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {preview && preview.count > preview.people.length && (
              <p className="text-xs text-muted-foreground">
                Showing the first {preview.people.length}.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
