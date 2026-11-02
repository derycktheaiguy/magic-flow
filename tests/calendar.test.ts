import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calendarItems, createEvent, eventInput, eventRange, getEvent, onDay, trashEvent, updateEvent, upcomingFor } from "@/lib/calendar/events";
import { addDays, monthGrid, startOfWeek, utcToZoned, zonedToUtc } from "@/lib/calendar/time";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { eventAttendees } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { createJob, jobInput } from "@/lib/projects/jobs";
import { createTask, taskInput } from "@/lib/projects/tasks";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });
const TZ = "America/Chicago";

type K = "M" | "N";
const orgs = {} as Record<K, { org: string; owner: string; crew: string; contact: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Cal " + k}, ${"cal-" + k.toLowerCase()}) returning id`;
  const ids: string[] = [];
  for (const [who, role] of [["owner", "owner"], ["crew", "field"]]) {
    const email = `${who}@cal-${k.toLowerCase()}.test`;
    const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
    await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${who + " " + k}, ${role})`;
    ids.push(u.id);
  }
  orgs[k] = { org: org.id, owner: ids[0], crew: ids[1], contact: "" };
  orgs[k].contact = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({ firstName: "Ann", lastName: k, email: "", phone: "", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "lead", lifecycleStage: "new", source: "manual", address: {}, tags: "" }),
      {},
    ),
  );
}

const ev = (over: Record<string, unknown> = {}) =>
  eventInput.parse({ title: "Roof inspection", type: "inspection", date: "2026-11-10", endDate: "", allDay: "", startTime: "09:30", endTime: "", location: "12 Oak St", description: "", attendees: [], ...over });

beforeAll(async () => {
  process.env.APP_TIMEZONE = TZ;
  await seed("M");
  await seed("N");
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("Business time zone", () => {
  it("converts wall time to UTC across daylight saving", () => {
    expect(zonedToUtc("2026-11-10T09:30", TZ).toISOString()).toBe("2026-11-10T15:30:00.000Z"); // CST, UTC-6
    expect(zonedToUtc("2026-07-10T09:30", TZ).toISOString()).toBe("2026-07-10T14:30:00.000Z"); // CDT, UTC-5
    expect(zonedToUtc("2026-03-08T03:30", TZ).toISOString()).toBe("2026-03-08T08:30:00.000Z"); // the morning clocks spring forward
    expect(utcToZoned(new Date("2026-11-11T04:30:00Z"), TZ)).toEqual({ day: "2026-11-10", time: "22:30" });
  });

  it("builds Sunday-first weeks and six-week month grids", () => {
    expect(startOfWeek("2026-11-04")).toBe("2026-11-01");
    const grid = monthGrid("2026-11-18");
    expect([grid[0], grid.length, grid[41]]).toEqual(["2026-11-01", 42, addDays("2026-11-01", 41)]);
  });

  it("stores all-day events as whole local days and timed events as one hour by default", () => {
    const allDay = eventRange(ev({ allDay: "on", startTime: "", endDate: "2026-11-11" }), TZ);
    expect([allDay.startsAt.toISOString(), allDay.endsAt.toISOString()]).toEqual(["2026-11-10T06:00:00.000Z", "2026-11-12T06:00:00.000Z"]);
    const timed = eventRange(ev(), TZ);
    expect(timed.endsAt.getTime() - timed.startsAt.getTime()).toBe(36e5);
    expect(eventInput.safeParse({ ...ev(), allDay: "", startTime: "", attendees: [] }).success).toBe(false);
    // An all-day form posts no time fields at all.
    expect(eventInput.safeParse({ title: "Delivery", type: "delivery", date: "2026-11-10", allDay: "on", attendees: [] }).success).toBe(true);
  });
});

describe("Calendar isolation", () => {
  it("keeps events inside their organization", async () => {
    const id = (await withTenant(db, ctx("M"), (tx) => createEvent(tx, ctx("M"), ev(), { type: "contact", id: orgs.M.contact })))!;
    await withTenant(db, ctx("N"), async (tx) => {
      expect(await getEvent(tx, id)).toBeNull();
      expect(await calendarItems(tx, "2026-11-01", "2026-11-30")).toHaveLength(0);
      expect(await updateEvent(tx, ctx("N"), id, ev({ title: "Hijack" }))).toBe(false);
      expect(await trashEvent(tx, ctx("N"), id)).toBe(false);
      expect(await createEvent(tx, ctx("N"), ev(), { type: "contact", id: orgs.M.contact })).toBeNull();
    });
  });

  it("refuses inviting people from another organization", async () => {
    const err = await withTenant(db, ctx("M"), (tx) => createEvent(tx, ctx("M"), ev({ attendees: [orgs.N.crew] }), null)).then(
      () => null,
      (e) => e as { cause?: { code?: string } },
    );
    expect(err?.cause?.code).toBe("23503");
    const id = (await withTenant(db, ctx("M"), (tx) => createEvent(tx, ctx("M"), ev(), null)))!;
    const rls = await withTenant(db, ctx("N"), (tx) => tx.insert(eventAttendees).values({ organizationId: orgs.M.org, eventId: id, profileId: orgs.M.crew })).then(
      () => null,
      (e) => e as { cause?: { code?: string } },
    );
    expect(rls?.cause?.code).toBe("42501");
  });
});

describe("Calendar items", () => {
  it("shows events, task due dates and job dates, filtered by person", async () => {
    await withTenant(db, ctx("M"), async (tx) => {
      const crewDay = (await createEvent(tx, ctx("M"), ev({ title: "Tear-off crew", type: "crew", date: "2026-11-12", allDay: "on", startTime: "", endDate: "2026-11-13", attendees: [orgs.M.crew] }), null))!;
      await createTask(tx, ctx("M"), { type: "contact", id: orgs.M.contact }, taskInput.parse({ title: "Send estimate", dueDate: "2026-11-11", assigneeId: "", priority: "normal", phaseId: "" }));
      await createJob(
        tx,
        ctx("M"),
        jobInput.parse({ name: "Deck", contactId: orgs.M.contact, type: "deck", status: "scheduled", ownerId: "", contractValue: "", budget: "", startDate: "2026-11-12", targetEndDate: "2026-11-20", description: "", siteAddress: { city: "Moore" } }),
      );
      const all = await calendarItems(tx, "2026-11-08", "2026-11-14");
      expect(all.map((i) => i.kind).sort()).toEqual(["event", "event", "event", "job_start", "task"].sort());
      expect(onDay(all, "2026-11-13").map((i) => i.id)).toEqual([crewDay]);
      expect(all.find((i) => i.title === "Roof inspection" && i.kind === "event")?.time).toBe("09:30");
      const crew = await calendarItems(tx, "2026-11-08", "2026-11-14", orgs.M.crew);
      expect(crew.map((i) => i.title)).toEqual(["Tear-off crew"]);
      expect((await calendarItems(tx, "2026-11-15", "2026-11-21")).some((i) => i.kind === "job_finish")).toBe(true);
    });
  });

  it("edits attendees, lists upcoming events on the record, and trashes", async () => {
    await withTenant(db, ctx("M"), async (tx) => {
      const later = new Date();
      later.setDate(later.getDate() + 3);
      const day = later.toISOString().slice(0, 10);
      const id = (await createEvent(tx, ctx("M"), ev({ date: day }), { type: "contact", id: orgs.M.contact }))!;
      await updateEvent(tx, ctx("M"), id, ev({ date: day, attendees: [orgs.M.crew, orgs.M.owner] }));
      expect((await getEvent(tx, id))!.attendees.map((a) => a.id).sort()).toEqual([orgs.M.crew, orgs.M.owner].sort());
      expect((await getEvent(tx, id))!.subjectLabel).toBe("Ann M");
      expect((await upcomingFor(tx, { type: "contact", id: orgs.M.contact })).map((u) => u.id)).toContain(id);
      await trashEvent(tx, ctx("M"), id);
      expect(await getEvent(tx, id)).toBeNull();
    });
  });
});
