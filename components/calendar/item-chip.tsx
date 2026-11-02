import { CheckSquare, Flag, HardHat } from "lucide-react";
import Link from "next/link";
import type { CalendarItem } from "@/lib/calendar/events";
import { fmtTime } from "@/lib/calendar/time";
import { cn } from "@/lib/utils";

// One color per kind of work, readable in light and dark themes.
export const TYPE_COLOR: Record<string, string> = {
  appointment: "border-l-sky-600 bg-sky-500/10",
  site_visit: "border-l-teal-600 bg-teal-500/10",
  inspection: "border-l-violet-600 bg-violet-500/10",
  install: "border-l-orange-600 bg-orange-500/10",
  crew: "border-l-amber-600 bg-amber-500/10",
  delivery: "border-l-lime-700 bg-lime-500/10",
  follow_up: "border-l-pink-600 bg-pink-500/10",
  meeting: "border-l-indigo-600 bg-indigo-500/10",
  other: "border-l-slate-500 bg-slate-500/10",
  task: "border-l-muted-foreground/50 bg-muted",
  job: "border-l-primary bg-primary/10",
};

export function ItemChip({
  item,
  compact = false,
  showPeople = false,
}: {
  item: CalendarItem;
  compact?: boolean;
  showPeople?: boolean;
}) {
  const Icon =
    item.kind === "task"
      ? CheckSquare
      : item.kind === "job_start"
        ? HardHat
        : item.kind === "job_finish"
          ? Flag
          : null;
  const prefix =
    item.kind === "job_start"
      ? "Starts: "
      : item.kind === "job_finish"
        ? "Finish: "
        : "";
  return (
    <Link
      href={item.href}
      title={[
        item.time && fmtTime(item.time),
        prefix + item.title,
        item.subjectLabel,
        item.location,
      ]
        .filter(Boolean)
        .join(" · ")}
      className={cn(
        "block rounded-md border-l-4 px-1.5 py-1 text-xs leading-tight hover:brightness-95 dark:hover:brightness-125",
        TYPE_COLOR[item.type] ?? TYPE_COLOR.other,
      )}
    >
      <span className="flex min-w-0 items-center gap-1">
        {Icon && <Icon className="size-3 shrink-0" aria-hidden />}
        {item.time && (
          <span className="shrink-0 font-semibold tabular-nums">
            {fmtTime(item.time)}
          </span>
        )}
        <span className="truncate font-medium">
          {prefix}
          {item.title}
        </span>
      </span>
      {!compact && (item.subjectLabel || item.location) && (
        <span className="mt-0.5 block truncate text-muted-foreground">
          {[item.subjectLabel, item.location].filter(Boolean).join(" · ")}
        </span>
      )}
      {!compact && showPeople && item.people.length > 0 && (
        <span className="mt-0.5 block truncate text-muted-foreground">
          {item.people.map((p) => p.name).join(", ")}
        </span>
      )}
    </Link>
  );
}
