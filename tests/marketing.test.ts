import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { timeline } from "@/lib/crm/activities";
import { createContact, getContact, updateContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { jobs } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { audienceFiltersSchema, exportAudience, getAudience, listAudiences, previewAudience, saveAudience, trashAudience } from "@/lib/marketing/audiences";
import { createJob, jobInput } from "@/lib/projects/jobs";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

type K = "R" | "S";
const orgs = {} as Record<K, { org: string; owner: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });
const people: Record<string, string> = {};

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Mkt " + k}, ${"mkt-" + k.toLowerCase()}) returning id`;
  const email = `owner@mkt-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id };
}

const person = (first: string, over: Record<string, unknown> = {}) =>
  contactInput.parse({
    firstName: first,
    lastName: "Client",
    email: `${first.toLowerCase()}@example.com`,
    phone: "405-555-0100",
    secondaryPhone: "",
    alternateContacts: [],
    companyId: "",
    ownerId: "",
    type: "past_client",
    lifecycleStage: "won",
    source: "manual",
    address: { line1: "1 Main St", city: "Moore", state: "OK", zip: "73160" },
    tags: "",
    ...over,
  });

async function doneJob(k: K, contactId: string, type: string, monthsAgo: number) {
  await withTenant(db, ctx(k), async (tx) => {
    const id = (await createJob(
      tx,
      ctx(k),
      jobInput.parse({ name: type, contactId, type, status: "complete", ownerId: "", contractValue: "", budget: "", startDate: "", targetEndDate: "", description: "", siteAddress: {} }),
    ))!;
    const d = new Date();
    d.setMonth(d.getMonth() - monthsAgo);
    await tx.update(jobs).set({ actualEndDate: d.toISOString().slice(0, 10) }).where(eq(jobs.id, id));
  });
}

beforeAll(async () => {
  await seed("R");
  await seed("S");
  await withTenant(db, ctx("R"), async (tx) => {
    people.roofOnly = await createContact(tx, ctx("R"), person("Rona", { tags: "storm" }), {});
    people.roofAndGutters = await createContact(tx, ctx("R"), person("Gus"), {});
    people.badPayer = await createContact(tx, ctx("R"), person("Nopay", { standing: "do_not_service", standingReason: "Never paid final invoice" }), {});
    people.watch = await createContact(tx, ctx("R"), person("Wendy", { standing: "watch" }), {});
    people.unsub = await createContact(tx, ctx("R"), person("Ursula", { emailConsent: "unsubscribed" }), {});
    people.noAddress = await createContact(tx, ctx("R"), person("Nadia", { address: {}, email: "", smsConsent: "consented" }), {});
    people.oldRoof = await createContact(tx, ctx("R"), person("Olga"), {});
  });
  for (const id of [people.roofOnly, people.badPayer, people.watch, people.unsub]) await doneJob("R", id, "roof", 18);
  await doneJob("R", people.roofAndGutters, "roof", 18);
  await doneJob("R", people.roofAndGutters, "gutters", 6);
  await doneJob("R", people.oldRoof, "roof", 60);
  await withTenant(db, ctx("S"), (tx) => createContact(tx, ctx("S"), person("Other"), {}));
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe("Audiences", () => {
  it("finds roof clients who have not had gutters, leaving out clients you won't serve", async () => {
    const f = audienceFiltersSchema.parse({ jobTypesDone: ["roof"], jobTypesNotDone: ["gutters"], lastJobMonthsMin: 12, lastJobMonthsMax: 36, channel: "email" });
    const p = await withTenant(db, ctx("R"), (tx) => previewAudience(tx, f, 100));
    expect(ids(p.people)).toEqual([people.roofOnly].sort());
    expect(p.leftOut).toEqual({ doNotService: 1, watch: 1, unsubscribed: 1 });
    expect(p.people[0].jobsDone).toEqual(["Roof"]);
    const withWatch = await withTenant(db, ctx("R"), (tx) => previewAudience(tx, { ...f, includeWatch: true }, 100));
    expect(ids(withWatch.people)).toEqual([people.roofOnly, people.watch].sort());
  });

  it("never includes a do-not-serve client, whatever the filters", async () => {
    const all = await withTenant(db, ctx("R"), (tx) => previewAudience(tx, { channel: "any", includeWatch: true }, 100));
    expect(ids(all.people)).not.toContain(people.badPayer);
    expect(all.count).toBe(6);
  });

  it("filters by channel, tag and city", async () => {
    await withTenant(db, ctx("R"), async (tx) => {
      expect(ids((await previewAudience(tx, { channel: "sms" })).people)).toEqual([people.noAddress]);
      expect((await previewAudience(tx, { channel: "mail" })).people.map((p) => p.id)).not.toContain(people.noAddress);
      expect(ids((await previewAudience(tx, { tagsAny: ["STORM"] })).people)).toEqual([people.roofOnly]);
      // Rona, Gus, Ursula and Olga; Wendy is "be careful" and Nopay is never included.
      expect((await previewAudience(tx, { cities: ["moore"] })).count).toBe(4);
    });
  });

  it("saves, exports and trashes audiences inside the organization", async () => {
    const id = (await withTenant(db, ctx("R"), (tx) => saveAudience(tx, ctx("R"), { name: "Gutter offer", description: null, filters: { jobTypesDone: ["roof"], jobTypesNotDone: ["gutters"] } })))!;
    const csv = await withTenant(db, ctx("R"), async (tx) => exportAudience(tx, ctx("R"), (await getAudience(tx, id))!));
    expect(csv).toContain("rona@example.com");
    expect(csv).not.toContain("nopay@example.com");
    await withTenant(db, ctx("S"), async (tx) => {
      expect(await getAudience(tx, id)).toBeNull();
      expect(await listAudiences(tx)).toHaveLength(0);
      expect(await saveAudience(tx, ctx("S"), { id, name: "Hijack", description: null, filters: {} })).toBeNull();
      expect(await trashAudience(tx, ctx("S"), id)).toBe(false);
      expect((await previewAudience(tx, { channel: "any" })).count).toBe(1);
    });
    expect(await withTenant(db, ctx("R"), (tx) => trashAudience(tx, ctx("R"), id))).toBe(true);
  });

  it("records standing and permission changes on the client's timeline", async () => {
    await withTenant(db, ctx("R"), async (tx) => {
      const c = (await getContact(tx, people.oldRoof))!;
      await updateContact(tx, ctx("R"), c.id, person("Olga", { standing: "watch", standingReason: "Slow to pay", emailConsent: "subscribed" }), {});
      const t = await timeline(tx, { type: "contact", id: c.id });
      expect(t.map((e) => e.body)).toEqual(expect.arrayContaining(["Good client → Be careful: Slow to pay", expect.stringContaining("email yes, send marketing email")]));
      expect((await getContact(tx, c.id))!.consentUpdatedAt).not.toBeNull();
    });
  });

  it("rejects filters it does not know", () => {
    expect(audienceFiltersSchema.safeParse({ jobTypesDone: ["spaceship"] }).success).toBe(false);
  });
});
