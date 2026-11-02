import { asc, eq } from "drizzle-orm";
import { EventForm } from "@/components/calendar/event-form";
import { tenantQuery } from "@/lib/auth/session";
import { getDeal } from "@/lib/boards/deals";
import {
  EVENT_LABELS,
  EVENT_TYPES,
  type EventSubject,
} from "@/lib/calendar/events";
import { isDay } from "@/lib/calendar/time";
import { getContact } from "@/lib/crm/contacts";
import {
  contactName,
  CRM_NOTE_TAKERS,
  formatAddress,
  isUuid,
} from "@/lib/crm/shared";
import { profiles } from "@/lib/db/schema";
import { todayISO } from "@/lib/format";
import { getJob, jobNo } from "@/lib/projects/jobs";
import { createEventAction } from "../actions";

export const metadata = { title: "New event" };
const PATHS: Record<string, string> = {
  contact: "contacts",
  opportunity: "deals",
  job: "jobs",
};

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const [type, id] = (sp.for ?? "").split(":");
  const wanted =
    type in PATHS && isUuid(id ?? "") ? ({ type, id } as EventSubject) : null;
  const data = await tenantQuery(async (tx) => {
    const people = await tx
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.isActive, true))
      .orderBy(asc(profiles.fullName));
    if (!wanted) return { people, subject: null, label: null, location: "" };
    if (wanted.type === "contact") {
      const c = await getContact(tx, wanted.id);
      return {
        people,
        subject: c && wanted,
        label: c && contactName(c),
        location: c ? formatAddress(c.address).replaceAll(" · ", ", ") : "",
      };
    }
    if (wanted.type === "job") {
      const j = await getJob(tx, wanted.id);
      return {
        people,
        subject: j && wanted,
        label: j && `${jobNo(j.jobNumber)} ${j.name}`,
        location: j ? formatAddress(j.siteAddress).replaceAll(" · ", ", ") : "",
      };
    }
    const d = await getDeal(tx, wanted.id);
    return {
      people,
      subject: d && wanted,
      label: d?.title ?? null,
      location: "",
    };
  }, CRM_NOTE_TAKERS);
  const date = isDay(sp.date) ? sp.date : todayISO();
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New event</h1>
      <EventForm
        action={createEventAction.bind(null, data.subject ?? null)}
        values={{
          title: "",
          type: data.subject?.type === "job" ? "crew" : "appointment",
          date,
          endDate: "",
          allDay: false,
          startTime: "09:00",
          endTime: "",
          location: data.location,
          description: "",
          attendees: [],
        }}
        types={EVENT_TYPES.map((t) => ({ value: t, label: EVENT_LABELS[t] }))}
        people={data.people}
        subjectLabel={data.label}
        cancelHref={
          data.subject
            ? `/${PATHS[data.subject.type]}/${data.subject.id}`
            : `/calendar?date=${date}`
        }
        submitLabel="Save event"
      />
    </div>
  );
}
