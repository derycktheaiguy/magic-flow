import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventForm } from "@/components/calendar/event-form";
import { TrashButton } from "@/components/crm/record-buttons";
import { tenantQuery } from "@/lib/auth/session";
import { EVENT_LABELS, EVENT_TYPES, getEvent } from "@/lib/calendar/events";
import { addDays, utcToZoned } from "@/lib/calendar/time";
import { CRM_NOTE_TAKERS, isUuid } from "@/lib/crm/shared";
import { profiles } from "@/lib/db/schema";
import { trashEventAction, updateEventAction } from "../../actions";

export const metadata = { title: "Event" };
const PATHS: Record<string, string> = {
  contact: "contacts",
  opportunity: "deals",
  job: "jobs",
};

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const ev = await getEvent(tx, id);
    return (
      ev && {
        ev,
        people: await tx
          .select({ id: profiles.id, fullName: profiles.fullName })
          .from(profiles)
          .where(eq(profiles.isActive, true))
          .orderBy(asc(profiles.fullName)),
      }
    );
  }, CRM_NOTE_TAKERS);
  if (!data) notFound();
  const { ev, people } = data;
  const s = utcToZoned(ev.startsAt);
  const e = utcToZoned(ev.endsAt);
  const lastDay = ev.allDay ? addDays(e.day, -1) : e.day;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href={`/calendar?view=week&date=${s.day}`}
          className="hover:text-foreground hover:underline"
        >
          Calendar
        </Link>
        {ev.subjectType && ev.subjectId && ev.subjectLabel && (
          <>
            {" · "}
            <Link
              href={`/${PATHS[ev.subjectType]}/${ev.subjectId}`}
              className="hover:text-foreground hover:underline"
            >
              {ev.subjectLabel}
            </Link>
          </>
        )}
      </nav>
      <h1 className="text-2xl font-semibold tracking-tight">{ev.title}</h1>
      <EventForm
        action={updateEventAction.bind(null, id)}
        values={{
          title: ev.title,
          type: ev.type,
          date: s.day,
          endDate: ev.allDay && lastDay !== s.day ? lastDay : "",
          allDay: ev.allDay,
          startTime: ev.allDay ? "" : s.time,
          endTime: ev.allDay ? "" : e.time,
          location: ev.location ?? "",
          description: ev.description ?? "",
          attendees: ev.attendees.map((a) => a.id),
        }}
        types={EVENT_TYPES.map((t) => ({ value: t, label: EVENT_LABELS[t] }))}
        people={people}
        cancelHref={`/calendar?view=week&date=${s.day}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton action={trashEventAction.bind(null, id)} what="event" />
      </div>
    </div>
  );
}
