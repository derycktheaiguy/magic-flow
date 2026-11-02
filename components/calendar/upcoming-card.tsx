import { CalendarDays, Plus } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EVENT_LABELS, type upcomingFor } from "@/lib/calendar/events";
import { fmtTime } from "@/lib/calendar/time";

// Next appointments for a client, deal or job, with a button to book one.
export function UpcomingCard({
  subject,
  events,
  canWrite,
}: {
  subject: string;
  events: Awaited<ReturnType<typeof upcomingFor>>;
  canWrite: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4" aria-hidden /> Upcoming
        </CardTitle>
        {canWrite && (
          <Link
            href={`/calendar/new?for=${subject}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Plus /> Schedule
          </Link>
        )}
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
        ) : (
          <ul className="grid gap-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/calendar/events/${e.id}`}
                  className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent"
                >
                  <span className="grid w-12 shrink-0 text-center leading-tight">
                    <span className="text-xs font-medium text-muted-foreground uppercase">
                      {new Date(`${e.when.day}T12:00:00Z`).toLocaleDateString(
                        "en-US",
                        { timeZone: "UTC", month: "short" },
                      )}
                    </span>
                    <span className="text-lg font-semibold">
                      {Number(e.when.day.slice(8))}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {e.title}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {EVENT_LABELS[e.type]} ·{" "}
                      {e.allDay ? "All day" : fmtTime(e.when.time)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
