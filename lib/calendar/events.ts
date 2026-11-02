import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { getDeal } from "@/lib/boards/deals";
import { addActivity } from "@/lib/crm/activities";
import { getContact } from "@/lib/crm/contacts";
import { contactName } from "@/lib/crm/shared";
import type { Subject } from "@/lib/crm/tags";
import {
  calendarEvents,
  contacts,
  eventAttendees,
  jobs,
  opportunities,
  profiles,
  tasks,
} from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { getJob, jobNo } from "@/lib/projects/jobs";
import { addDays, businessZone, utcToZoned, zonedToUtc } from "./time";

export const EVENT_TYPES = [
  "appointment",
  "site_visit",
  "inspection",
  "install",
  "crew",
  "delivery",
  "follow_up",
  "meeting",
  "other",
] as const;
export const EVENT_LABELS: Record<(typeof EVENT_TYPES)[number], string> = {
  appointment: "Appointment",
  site_visit: "Site visit",
  inspection: "Inspection",
  install: "Install",
  crew: "Crew day",
  delivery: "Delivery",
  follow_up: "Follow-up",
  meeting: "Meeting",
  other: "Other",
};
export type EventSubject = Subject & {
  type: "contact" | "opportunity" | "job";
};

const time = z.string().regex(/^\d{2}:\d{2}$/, "Pick a time.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

export const eventInput = z
  .object({
    title: z.string().trim().min(1, "Name the event.").max(200),
    type: z.enum(EVENT_TYPES),
    date: day,
    // Fields the form hides (times on all-day events, last day on timed ones) may be missing.
    endDate: day.or(z.literal("")).optional().transform((v) => v || null),
    allDay: z
      .union([z.literal("on"), z.literal("")])
      .optional()
      .transform((v) => v === "on"),
    startTime: time.or(z.literal("")).optional().transform((v) => v || null),
    endTime: time.or(z.literal("")).optional().transform((v) => v || null),
    location: z
      .string()
      .trim()
      .max(300)
      .optional()
      .transform((v) => v || null),
    description: z
      .string()
      .trim()
      .max(5000)
      .optional()
      .transform((v) => v || null),
    attendees: z.array(z.uuid()).max(50),
  })
  .superRefine((v, ctx) => {
    if (!v.allDay && !v.startTime)
      ctx.addIssue({
        code: "custom",
        path: ["startTime"],
        message: "Pick a start time, or make it all day.",
      });
    if (v.endDate && v.endDate < v.date)
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Ends before it starts.",
      });
  });
export type EventInput = z.infer<typeof eventInput>;

// Turns form fields into the stored UTC range. Timed events default to one hour.
export function eventRange(v: EventInput, tz = businessZone()) {
  if (v.allDay) {
    return {
      startsAt: zonedToUtc(v.date, tz),
      endsAt: zonedToUtc(addDays(v.endDate ?? v.date, 1), tz),
    };
  }
  const startsAt = zonedToUtc(`${v.date}T${v.startTime}`, tz);
  let endsAt = v.endTime
    ? zonedToUtc(`${v.endDate ?? v.date}T${v.endTime}`, tz)
    : new Date(startsAt.getTime() + 36e5);
  if (endsAt < startsAt) endsAt = new Date(startsAt.getTime() + 36e5);
  return { startsAt, endsAt };
}

async function subjectOk(tx: Tx, s: EventSubject) {
  if (s.type === "contact") return !!(await getContact(tx, s.id));
  if (s.type === "opportunity") return !!(await getDeal(tx, s.id));
  if (s.type === "job") return !!(await getJob(tx, s.id));
  return false;
}

async function setAttendees(
  tx: Tx,
  ctx: TenantContext,
  eventId: string,
  people: string[],
) {
  await tx.delete(eventAttendees).where(eq(eventAttendees.eventId, eventId));
  const unique = [...new Set(people)];
  if (unique.length)
    await tx
      .insert(eventAttendees)
      .values(
        unique.map((profileId) => ({
          organizationId: ctx.organizationId,
          eventId,
          profileId,
          response: "accepted" as const,
        })),
      );
}

export async function createEvent(
  tx: Tx,
  ctx: TenantContext,
  input: EventInput,
  subject: EventSubject | null,
) {
  if (subject && !(await subjectOk(tx, subject))) return null;
  const { startsAt, endsAt } = eventRange(input);
  const [row] = await tx
    .insert(calendarEvents)
    .values({
      organizationId: ctx.organizationId,
      title: input.title,
      type: input.type,
      description: input.description,
      location: input.location,
      allDay: input.allDay,
      startsAt,
      endsAt,
      subjectType: subject?.type ?? null,
      subjectId: subject?.id ?? null,
      createdBy: ctx.profileId,
    })
    .returning({ id: calendarEvents.id });
  await setAttendees(
    tx,
    ctx,
    row.id,
    input.attendees.length ? input.attendees : [ctx.profileId],
  );
  if (subject) {
    const when = utcToZoned(startsAt);
    await addActivity(tx, ctx, subject, {
      type: "system",
      body: `Scheduled ${EVENT_LABELS[input.type].toLowerCase()}: ${input.title} on ${when.day}`,
      metadata: { eventId: row.id },
    });
  }
  await audit(tx, ctx, "event.create", { type: "event", id: row.id });
  return row.id;
}

export async function updateEvent(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  input: EventInput,
) {
  const { startsAt, endsAt } = eventRange(input);
  const rows = await tx
    .update(calendarEvents)
    .set({
      title: input.title,
      type: input.type,
      description: input.description,
      location: input.location,
      allDay: input.allDay,
      startsAt,
      endsAt,
      updatedAt: new Date(),
    })
    .where(and(eq(calendarEvents.id, id), isNull(calendarEvents.deletedAt)))
    .returning({ id: calendarEvents.id });
  if (!rows.length) return false;
  await setAttendees(
    tx,
    ctx,
    id,
    input.attendees.length ? input.attendees : [ctx.profileId],
  );
  await audit(tx, ctx, "event.update", { type: "event", id });
  return true;
}

export async function trashEvent(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .update(calendarEvents)
    .set({ deletedAt: new Date() })
    .where(and(eq(calendarEvents.id, id), isNull(calendarEvents.deletedAt)))
    .returning({ title: calendarEvents.title });
  if (rows.length)
    await audit(
      tx,
      ctx,
      "event.trash",
      { type: "event", id },
      { title: rows[0].title },
    );
  return rows.length > 0;
}

export async function getEvent(tx: Tx, id: string) {
  const [e] = await tx
    .select()
    .from(calendarEvents)
    .where(and(eq(calendarEvents.id, id), isNull(calendarEvents.deletedAt)));
  if (!e) return null;
  const people = await tx
    .select({ id: profiles.id, fullName: profiles.fullName })
    .from(eventAttendees)
    .innerJoin(profiles, eq(profiles.id, eventAttendees.profileId))
    .where(eq(eventAttendees.eventId, id));
  return {
    ...e,
    attendees: people,
    subjectLabel:
      e.subjectType && e.subjectId
        ? await subjectLabel(tx, e.subjectType, e.subjectId)
        : null,
  };
}

async function subjectLabel(tx: Tx, type: string, id: string) {
  if (type === "contact") {
    const c = await getContact(tx, id);
    return c ? contactName(c) : null;
  }
  if (type === "opportunity") return (await getDeal(tx, id))?.title ?? null;
  if (type === "job") {
    const j = await getJob(tx, id);
    return j ? `${jobNo(j.jobNumber)} ${j.name}` : null;
  }
  return null;
}

export type CalendarItem = {
  id: string;
  kind: "event" | "task" | "job_start" | "job_finish";
  title: string;
  type: string;
  day: string; // first day in the business zone
  lastDay: string; // last day it covers
  time: string | null; // start time, null for all-day items
  endTime: string | null;
  href: string;
  people: { id: string; name: string }[];
  subjectLabel: string | null;
  location: string | null;
};

const PATHS: Record<string, string> = {
  contact: "contacts",
  opportunity: "deals",
  job: "jobs",
};

// Everything on the calendar between two days (inclusive): events, open task
// due dates and job start and finish dates. `who` limits it to one person.
export async function calendarItems(
  tx: Tx,
  from: string,
  to: string,
  who?: string,
): Promise<CalendarItem[]> {
  const tz = businessZone();
  const start = zonedToUtc(from, tz);
  const end = zonedToUtc(addDays(to, 1), tz);

  const evWhere = [
    isNull(calendarEvents.deletedAt),
    lt(calendarEvents.startsAt, end),
    gt(calendarEvents.endsAt, start),
  ];
  if (who)
    evWhere.push(
      sql`exists (select 1 from event_attendees a where a.event_id = ${calendarEvents.id} and a.profile_id = ${who})`,
    );
  const evs = await tx
    .select({
      id: calendarEvents.id,
      title: calendarEvents.title,
      type: calendarEvents.type,
      startsAt: calendarEvents.startsAt,
      endsAt: calendarEvents.endsAt,
      allDay: calendarEvents.allDay,
      location: calendarEvents.location,
      subjectType: calendarEvents.subjectType,
      subjectId: calendarEvents.subjectId,
      contactFirst: contacts.firstName,
      contactLast: contacts.lastName,
      dealTitle: opportunities.title,
      jobName: jobs.name,
      jobNumber: jobs.jobNumber,
    })
    .from(calendarEvents)
    .leftJoin(
      contacts,
      and(
        eq(calendarEvents.subjectType, "contact"),
        eq(contacts.id, calendarEvents.subjectId),
      ),
    )
    .leftJoin(
      opportunities,
      and(
        eq(calendarEvents.subjectType, "opportunity"),
        eq(opportunities.id, calendarEvents.subjectId),
      ),
    )
    .leftJoin(
      jobs,
      and(
        eq(calendarEvents.subjectType, "job"),
        eq(jobs.id, calendarEvents.subjectId),
      ),
    )
    .where(and(...evWhere))
    .orderBy(asc(calendarEvents.startsAt))
    .limit(2000);
  const people = evs.length
    ? await tx
        .select({
          eventId: eventAttendees.eventId,
          id: profiles.id,
          name: profiles.fullName,
        })
        .from(eventAttendees)
        .innerJoin(profiles, eq(profiles.id, eventAttendees.profileId))
        .where(
          inArray(
            eventAttendees.eventId,
            evs.map((e) => e.id),
          ),
        )
    : [];

  const items: CalendarItem[] = evs.map((e) => {
    const s = utcToZoned(e.startsAt, tz);
    // An all-day event ends at midnight after its last day.
    const last = utcToZoned(
      new Date(e.endsAt.getTime() - (e.allDay ? 1 : 0)),
      tz,
    );
    return {
      id: e.id,
      kind: "event",
      title: e.title,
      type: e.type,
      day: s.day,
      lastDay: last.day < s.day ? s.day : last.day,
      time: e.allDay ? null : s.time,
      endTime: e.allDay ? null : utcToZoned(e.endsAt, tz).time,
      href: `/calendar/events/${e.id}`,
      people: people
        .filter((p) => p.eventId === e.id)
        .map(({ id, name }) => ({ id, name })),
      subjectLabel:
        e.subjectType === "contact" && e.contactFirst
          ? contactName({ firstName: e.contactFirst, lastName: e.contactLast })
          : e.subjectType === "opportunity"
            ? e.dealTitle
            : e.subjectType === "job" && e.jobNumber
              ? `${jobNo(e.jobNumber)} ${e.jobName}`
              : null,
      location: e.location,
    };
  });

  const taskWhere = [
    isNull(tasks.deletedAt),
    ne(tasks.status, "done"),
    gte(tasks.dueDate, from),
    sql`${tasks.dueDate} <= ${to}`,
  ];
  if (who) taskWhere.push(eq(tasks.assigneeId, who));
  const due = await tx
    .select({
      id: tasks.id,
      title: tasks.title,
      dueDate: tasks.dueDate,
      subjectType: tasks.subjectType,
      subjectId: tasks.subjectId,
      assigneeId: tasks.assigneeId,
      assignee: profiles.fullName,
    })
    .from(tasks)
    .leftJoin(profiles, eq(profiles.id, tasks.assigneeId))
    .where(and(...taskWhere))
    .limit(1000);
  for (const t of due)
    items.push({
      id: t.id,
      kind: "task",
      title: t.title,
      type: "task",
      day: t.dueDate!,
      lastDay: t.dueDate!,
      time: null,
      endTime: null,
      href: `/${PATHS[t.subjectType] ?? "contacts"}/${t.subjectId}`,
      people: t.assigneeId
        ? [{ id: t.assigneeId, name: t.assignee ?? "" }]
        : [],
      subjectLabel: null,
      location: null,
    });

  const jobWhere = [
    isNull(jobs.deletedAt),
    or(
      and(gte(jobs.startDate, from), sql`${jobs.startDate} <= ${to}`),
      and(gte(jobs.targetEndDate, from), sql`${jobs.targetEndDate} <= ${to}`),
    ),
  ];
  if (who) jobWhere.push(eq(jobs.ownerId, who));
  const js = await tx
    .select({
      id: jobs.id,
      name: jobs.name,
      jobNumber: jobs.jobNumber,
      startDate: jobs.startDate,
      targetEndDate: jobs.targetEndDate,
      ownerId: jobs.ownerId,
      owner: profiles.fullName,
      city: sql<string | null>`${jobs.siteAddress}->>'city'`,
    })
    .from(jobs)
    .leftJoin(profiles, eq(profiles.id, jobs.ownerId))
    .where(and(...jobWhere))
    .limit(1000);
  for (const j of js) {
    const base = {
      title: `${jobNo(j.jobNumber)} ${j.name}`,
      time: null,
      endTime: null,
      href: `/jobs/${j.id}`,
      people: j.ownerId ? [{ id: j.ownerId, name: j.owner ?? "" }] : [],
      subjectLabel: null,
      location: j.city,
    };
    if (j.startDate && j.startDate >= from && j.startDate <= to)
      items.push({
        ...base,
        id: `${j.id}:start`,
        kind: "job_start",
        type: "job",
        day: j.startDate,
        lastDay: j.startDate,
      });
    if (j.targetEndDate && j.targetEndDate >= from && j.targetEndDate <= to)
      items.push({
        ...base,
        id: `${j.id}:finish`,
        kind: "job_finish",
        type: "job",
        day: j.targetEndDate,
        lastDay: j.targetEndDate,
      });
  }

  // All-day items first, then by start time.
  return items.sort(
    (a, b) =>
      a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? ""),
  );
}

// Items that touch a given day, for the month and week cells.
export const onDay = (items: CalendarItem[], day: string) =>
  items.filter((i) => i.day <= day && i.lastDay >= day);

export async function upcomingFor(tx: Tx, subject: EventSubject, limit = 5) {
  const rows = await tx
    .select({
      id: calendarEvents.id,
      title: calendarEvents.title,
      type: calendarEvents.type,
      startsAt: calendarEvents.startsAt,
      allDay: calendarEvents.allDay,
    })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.subjectType, subject.type),
        eq(calendarEvents.subjectId, subject.id),
        isNull(calendarEvents.deletedAt),
        sql`${calendarEvents.endsAt} > now()`,
      ),
    )
    .orderBy(asc(calendarEvents.startsAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, when: utcToZoned(r.startsAt) }));
}
