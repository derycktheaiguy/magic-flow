import { asc, eq } from "drizzle-orm";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { ItemChip } from "@/components/calendar/item-chip";
import { WhoFilter } from "@/components/calendar/who-filter";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { calendarItems, onDay, type CalendarItem } from "@/lib/calendar/events";
import {
  addDays,
  addMonths,
  isDay,
  monthGrid,
  startOfMonth,
  startOfWeek,
} from "@/lib/calendar/time";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { profiles } from "@/lib/db/schema";
import { todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Calendar" };

const VIEWS = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "team", label: "Team" },
  { key: "agenda", label: "Agenda" },
] as const;
type View = (typeof VIEWS)[number]["key"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const label = (day: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...opts,
  });

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const today = todayISO();
  const view: View = VIEWS.some((v) => v.key === sp.view)
    ? (sp.view as View)
    : "month";
  const date = isDay(sp.date) ? sp.date : today;
  const who = sp.who && isUuid(sp.who) ? sp.who : undefined;

  const range =
    view === "month"
      ? (() => {
          const g = monthGrid(date);
          return {
            from: g[0],
            to: g[41],
            prev: addMonths(date, -1),
            next: addMonths(date, 1),
            title: label(startOfMonth(date), {
              month: "long",
              year: "numeric",
            }),
          };
        })()
      : view === "agenda"
        ? {
            from: date,
            to: addDays(date, 13),
            prev: addDays(date, -14),
            next: addDays(date, 14),
            title: `${label(date, { month: "short", day: "numeric" })} – ${label(addDays(date, 13), { month: "short", day: "numeric", year: "numeric" })}`,
          }
        : (() => {
            const s = startOfWeek(date);
            return {
              from: s,
              to: addDays(s, 6),
              prev: addDays(s, -7),
              next: addDays(s, 7),
              title: `${label(s, { month: "short", day: "numeric" })} – ${label(addDays(s, 6), { month: "short", day: "numeric", year: "numeric" })}`,
            };
          })();

  const { items, people, canWrite } = await tenantQuery(async (tx, s) => ({
    items: await calendarItems(
      tx,
      range.from,
      range.to,
      view === "team" ? undefined : who,
    ),
    people: await tx
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.isActive, true))
      .orderBy(asc(profiles.fullName)),
    canWrite: (CRM_NOTE_TAKERS as readonly string[]).includes(s.role),
  }));
  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ view, date, who, ...p }))
      if (v) u.set(k, v);
    return `/calendar?${u}`;
  };

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-2xl font-semibold tracking-tight">Calendar</h1>
        <div className="flex items-center gap-1">
          <Link
            href={href({ date: range.prev })}
            aria-label="Previous"
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronLeft />
          </Link>
          <Link
            href={href({ date: today })}
            className={buttonVariants({ variant: "outline" })}
          >
            Today
          </Link>
          <Link
            href={href({ date: range.next })}
            aria-label="Next"
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ChevronRight />
          </Link>
        </div>
        <h2 className="mr-auto text-lg font-medium">{range.title}</h2>
        <nav aria-label="View" className="flex rounded-lg border p-0.5">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={href({ view: v.key })}
              aria-current={v.key === view ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-md px-3 text-sm font-medium",
                v.key === view
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent",
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
        {view !== "team" && <WhoFilter people={people} value={who ?? ""} />}
        {canWrite && (
          <Link
            href={`/calendar/new?date=${date >= today ? date : today}`}
            className={buttonVariants({ size: "lg" })}
          >
            <Plus /> New event
          </Link>
        )}
      </div>

      {view === "month" && (
        <Month date={date} today={today} items={items} href={href} />
      )}
      {view === "week" && (
        <Week
          from={range.from}
          today={today}
          items={items}
          canWrite={canWrite}
        />
      )}
      {view === "team" && (
        <Team from={range.from} today={today} items={items} people={people} />
      )}
      {view === "agenda" && (
        <Agenda from={range.from} to={range.to} today={today} items={items} />
      )}
    </div>
  );
}

function Month({
  date,
  today,
  items,
  href,
}: {
  date: string;
  today: string;
  items: CalendarItem[];
  href: (p: Record<string, string>) => string;
}) {
  const grid = monthGrid(date);
  const month = date.slice(0, 7);
  return (
    <Card className="overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b bg-muted/50 text-center text-xs font-medium text-muted-foreground">
        {DOW.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))]">
        {grid.map((day, i) => {
          const list = onDay(items, day);
          const out = day.slice(0, 7) !== month;
          return (
            <div
              key={day}
              className={cn(
                "min-h-16 min-w-0 border-b p-1 sm:min-h-28",
                i % 7 !== 6 && "border-r",
                out && "bg-muted/30",
              )}
            >
              <Link
                href={href({ view: "agenda", date: day })}
                aria-label={`${label(day, { weekday: "long", month: "long", day: "numeric" })}, ${list.length} items`}
                className={cn(
                  "mb-1 grid size-7 place-items-center rounded-full text-sm font-medium hover:bg-accent",
                  day === today &&
                    "bg-primary text-primary-foreground hover:bg-primary",
                  out && day !== today && "text-muted-foreground",
                )}
              >
                {Number(day.slice(8))}
              </Link>
              {/* Phones show dots; tapping the date opens that day. */}
              <div className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                {list.slice(0, 4).map((it) => (
                  <span
                    key={it.id}
                    className="size-1.5 rounded-full bg-primary"
                  />
                ))}
              </div>
              <ul className="hidden min-w-0 grid-cols-1 gap-0.5 sm:grid">
                {list.slice(0, 3).map((it) => (
                  <li key={it.id}>
                    <ItemChip item={it} compact />
                  </li>
                ))}
                {list.length > 3 && (
                  <li>
                    <Link
                      href={href({ view: "agenda", date: day })}
                      className="px-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      +{list.length - 3} more
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Week({
  from,
  today,
  items,
  canWrite,
}: {
  from: string;
  today: string;
  items: CalendarItem[];
  canWrite: boolean;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <div className="grid gap-2 md:grid-cols-7">
      {days.map((day) => {
        const list = onDay(items, day);
        return (
          <Card
            key={day}
            className={cn(
              "min-w-0 gap-2 p-2",
              day === today && "ring-2 ring-primary",
            )}
          >
            <div className="flex items-baseline justify-between gap-1 px-1">
              <span className="text-sm font-semibold">
                {label(day, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </span>
              {canWrite && (
                <Link
                  href={`/calendar/new?date=${day}`}
                  aria-label={`New event on ${label(day, { month: "long", day: "numeric" })}`}
                  className="text-muted-foreground hover:text-primary"
                >
                  <Plus className="size-4" />
                </Link>
              )}
            </div>
            {list.length === 0 ? (
              <p className="px-1 text-xs text-muted-foreground">Free</p>
            ) : (
              <ul className="grid gap-1">
                {list.map((it) => (
                  <li key={it.id}>
                    <ItemChip item={it} showPeople />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function Team({
  from,
  today,
  items,
  people,
}: {
  from: string;
  today: string;
  items: CalendarItem[];
  people: { id: string; fullName: string }[];
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const unassigned = items.filter((i) => i.people.length === 0);
  const rows = [
    ...people.map((p) => ({
      id: p.id,
      name: p.fullName,
      list: items.filter((i) => i.people.some((x) => x.id === p.id)),
    })),
    ...(unassigned.length
      ? [{ id: "none", name: "Unassigned", list: unassigned }]
      : []),
  ];
  return (
    <Card className="min-w-0 overflow-x-auto p-0">
      <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="sticky left-0 w-36 bg-muted p-2 text-left font-medium">
              Person
            </th>
            {days.map((d) => (
              <th
                key={d}
                className={cn(
                  "p-2 text-left font-medium",
                  d === today && "text-primary",
                )}
              >
                {label(d, { weekday: "short", day: "numeric" })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t align-top">
              <th
                scope="row"
                className="sticky left-0 bg-card p-2 text-left font-medium"
              >
                {r.name}
                <span className="block text-xs font-normal text-muted-foreground">
                  {r.list.filter((i) => i.kind === "event").length} events
                </span>
              </th>
              {days.map((d) => (
                <td
                  key={d}
                  className={cn("border-l p-1", d === today && "bg-primary/5")}
                >
                  <div className="grid gap-1">
                    {onDay(r.list, d).map((it) => (
                      <ItemChip key={it.id} item={it} compact />
                    ))}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Agenda({
  from,
  to,
  today,
  items,
}: {
  from: string;
  to: string;
  today: string;
  items: CalendarItem[];
}) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const withItems = days.filter((d) => onDay(items, d).length);
  if (!withItems.length)
    return (
      <Card className="p-10 text-center text-muted-foreground">
        Nothing scheduled for these two weeks.
      </Card>
    );
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3">
      {withItems.map((d) => (
        <Card
          key={d}
          className={cn("gap-2 p-3", d === today && "ring-2 ring-primary")}
        >
          <h3 className="font-semibold">
            {d === today ? "Today · " : ""}
            {label(d, { weekday: "long", month: "long", day: "numeric" })}
          </h3>
          <ul className="grid gap-1.5">
            {onDay(items, d).map((it) => (
              <li key={it.id}>
                <ItemChip item={it} showPeople />
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
