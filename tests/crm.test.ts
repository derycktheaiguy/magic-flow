import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addActivity, deleteOwnNote, findMentions, setPinned, timeline } from "@/lib/crm/activities";
import { createCompany, getCompany, listCompanies, trashCompany } from "@/lib/crm/companies";
import { createContact, getContact, listContacts, trashContact, updateContact } from "@/lib/crm/contacts";
import { alternatesSchema, companyInput, contactInput, type ContactInput } from "@/lib/crm/shared";
import { setTags, tagsFor } from "@/lib/crm/tags";
import * as schema from "@/lib/db/schema";
import { activities, companies, contacts, taggables, tags } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

const orgs: Record<"C" | "D", { org: string; owner: string; teammate: string }> = {} as never;
const ctx = (k: "C" | "D"): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seedOrg(k: "C" | "D") {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"CRM " + k}, ${"crm-" + k.toLowerCase()}) returning id`;
  const ids: string[] = [];
  for (const [who, name] of [["owner", "Owner " + k], ["dana", "Dana Ruiz"]]) {
    const email = `${who}@crm-${k.toLowerCase()}.test`;
    const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
    await adminSql`insert into profiles (id, organization_id, email, full_name, role)
      values (${u.id}, ${org.id}, ${email}, ${name}, ${who === "owner" ? "owner" : "sales"})`;
    ids.push(u.id);
  }
  orgs[k] = { org: org.id, owner: ids[0], teammate: ids[1] };
}

const contact = (over: Partial<Record<string, unknown>> = {}): ContactInput =>
  contactInput.parse({
    firstName: "Pat",
    lastName: "Homeowner",
    email: "",
    phone: "(555) 010-2030",
    secondaryPhone: "",
    alternateContacts: [],
    companyId: "",
    ownerId: "",
    type: "lead",
    lifecycleStage: "new",
    source: "manual",
    address: { line1: "12 Oak St", line2: "", city: "Tulsa", state: "OK", zip: "" },
    tags: "",
    ...over,
  });

const fkError = async (p: Promise<unknown>) => {
  const err = (await p.then(() => null, (e) => e)) as { cause?: { code?: string } } | null;
  expect(err, "expected the database to refuse").not.toBeNull();
  expect(err?.cause?.code).toBe("23503");
};

let cContact = "";
let dCompany = "";

beforeAll(async () => {
  await seedOrg("C");
  await seedOrg("D");
  cContact = await withTenant(db, ctx("C"), (tx) => createContact(tx, ctx("C"), contact({ tags: "Roof, storm" }), {}));
  dCompany = await withTenant(db, ctx("D"), (tx) =>
    createCompany(
      tx,
      ctx("D"),
      companyInput.parse({ name: "D Supply", website: "", phone: "", type: "supplier", industry: "", notes: "", address: {}, tags: "vendor" }),
      {},
    ),
  );
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("CRM tenant isolation", () => {
  it("keeps contacts, companies, activities and tags inside their organization", async () => {
    await withTenant(db, ctx("C"), (tx) => addActivity(tx, ctx("C"), { type: "contact", id: cContact }, { type: "note", body: "Called" }));
    await withTenant(db, ctx("D"), async (tx) => {
      expect(await getContact(tx, cContact)).toBeNull();
      expect(await listContacts(tx)).toHaveLength(0);
      expect(await timeline(tx, { type: "contact", id: cContact })).toHaveLength(0);
      expect((await tx.select().from(tags)).map((t) => t.name)).toEqual(["vendor"]);
      expect(await tx.select().from(taggables).where(eq(taggables.subjectId, cContact))).toHaveLength(0);
    });
    await withTenant(db, ctx("C"), async (tx) => {
      expect(await getCompany(tx, dCompany)).toBeNull();
      expect(await listCompanies(tx)).toHaveLength(0);
    });
  });

  it("cannot update or trash another organization's records", async () => {
    await withTenant(db, ctx("D"), async (tx) => {
      expect(await updateContact(tx, ctx("D"), cContact, contact({ firstName: "Hijacked" }), {})).toBe(false);
      expect(await trashContact(tx, ctx("D"), cContact)).toBe(false);
    });
    await withTenant(db, ctx("C"), async (tx) => expect(await trashCompany(tx, ctx("C"), dCompany)).toBe(false));
    const [row] = await adminSql`select first_name, deleted_at from contacts where id = ${cContact}`;
    expect(row).toMatchObject({ first_name: "Pat", deleted_at: null });
  });

  it("refuses references to another organization's company, user or tag", async () => {
    await fkError(withTenant(db, ctx("C"), (tx) => createContact(tx, ctx("C"), contact({ companyId: dCompany }), {})));
    await fkError(withTenant(db, ctx("C"), (tx) => createContact(tx, ctx("C"), contact({ ownerId: orgs.D.owner }), {})));
    const [dTag] = await adminSql`select id from tags where organization_id = ${orgs.D.org}`;
    await fkError(
      withTenant(db, ctx("C"), (tx) =>
        tx.insert(taggables).values({ organizationId: orgs.C.org, tagId: dTag.id, subjectType: "contact", subjectId: cContact }),
      ),
    );
    await fkError(
      withTenant(db, ctx("C"), (tx) =>
        tx.insert(activities).values({ organizationId: orgs.C.org, actorId: orgs.D.owner, subjectType: "contact", subjectId: cContact }),
      ),
    );
  });

  it("cannot write CRM rows into another organization", async () => {
    const err = await withTenant(db, ctx("C"), (tx) =>
      tx.insert(contacts).values({ organizationId: orgs.D.org, firstName: "Sneaky" }),
    ).then(() => null, (e) => e as { cause?: { code?: string } });
    expect(err?.cause?.code).toBe("42501");
  });
});

describe("CRM records", () => {
  it("records a stage change on the timeline", async () => {
    await withTenant(db, ctx("C"), async (tx) => {
      await updateContact(tx, ctx("C"), cContact, contact({ lifecycleStage: "qualified", tags: "roof" }), {});
      const entries = await timeline(tx, { type: "contact", id: cContact });
      expect(entries[0]).toMatchObject({ type: "status_change", body: "New → Qualified" });
    });
  });

  it("reuses tags case-insensitively and replaces a record's tags", async () => {
    await withTenant(db, ctx("C"), async (tx) => {
      const names = (await tx.select().from(tags)).map((t) => t.name).sort();
      expect(names).toEqual(["Roof", "storm"]);
      expect((await tagsFor(tx, "contact", [cContact])).get(cContact)).toEqual(["Roof"]);
      await setTags(tx, ctx("C"), { type: "contact", id: cContact }, []);
      expect((await tagsFor(tx, "contact", [cContact])).get(cContact)).toBeUndefined();
    });
  });

  it("stores @mentions of teammates and lets only the author delete a note", async () => {
    const { id, mentions } = await withTenant(db, ctx("C"), (tx) =>
      addActivity(tx, ctx("C"), { type: "contact", id: cContact }, { type: "note", body: "@dana can you call them back?" }),
    );
    expect(mentions).toEqual([orgs.C.teammate]);
    const teammate: TenantContext = { ...ctx("C"), profileId: orgs.C.teammate, role: "sales" };
    expect(await withTenant(db, teammate, (tx) => deleteOwnNote(tx, teammate, id))).toBe(false);
    expect(await withTenant(db, ctx("C"), (tx) => deleteOwnNote(tx, ctx("C"), id))).toBe(true);
  });

  it("matches @mentions by first or full name only at a word boundary", () => {
    const people = [
      { id: "1", fullName: "Dana Ruiz" },
      { id: "2", fullName: "Dan Ortiz" },
    ];
    expect(findMentions("thanks @Dana Ruiz", people)).toEqual(["1"]);
    expect(findMentions("ask @dan", people)).toEqual(["2"]);
    expect(findMentions("mail dana@example.com", people)).toEqual([]);
  });

  it("finds contacts by name, phone digits and company, treating % literally", async () => {
    await withTenant(db, ctx("C"), async (tx) => {
      expect(await listContacts(tx, { q: "homeown" })).toHaveLength(1);
      expect(await listContacts(tx, { q: "555-010" })).toHaveLength(1);
      expect(await listContacts(tx, { q: "%" })).toHaveLength(0);
    });
  });

  it("hides trashed contacts and unlinks contacts from a trashed company", async () => {
    await withTenant(db, ctx("C"), async (tx) => {
      const co = await createCompany(
        tx,
        ctx("C"),
        companyInput.parse({ name: "Acme Roofing", website: "", phone: "", type: "customer", industry: "", notes: "", address: {}, tags: "" }),
        {},
      );
      const id = await createContact(tx, ctx("C"), contact({ firstName: "Sam", companyId: co }), {});
      expect(await listContacts(tx, { q: "acme" })).toHaveLength(1);
      expect((await listCompanies(tx, { q: "acme" }))[0].contactCount).toBe(1);
      await trashCompany(tx, ctx("C"), co);
      expect((await getContact(tx, id))?.companyId).toBeNull();
      await trashContact(tx, ctx("C"), id);
      expect(await getContact(tx, id)).toBeNull();
      expect((await tx.select().from(companies).where(eq(companies.id, co)))[0].deletedAt).not.toBeNull();
    });
  });

  it("keeps alternate contact people, drops blank rows and finds the client by them", async () => {
    const blank = { name: "", relationship: "", phone: "", email: "" };
    expect(alternatesSchema.parse([blank, { ...blank, name: "Jo Ruiz", relationship: "Spouse", phone: "405-684-3433" }])).toEqual([
      { name: "Jo Ruiz", relationship: "Spouse", phone: "405-684-3433" },
    ]);
    const bad = alternatesSchema.safeParse([blank, { ...blank, phone: "555" }]);
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].path).toEqual([1, "name"]);
    await withTenant(db, ctx("C"), async (tx) => {
      const id = await createContact(
        tx,
        ctx("C"),
        contact({ firstName: "Lee", lastName: "Owner", alternateContacts: [{ ...blank, name: "Tina Tenant", relationship: "Tenant", phone: "(918) 555-7788" }] }),
        {},
      );
      expect((await getContact(tx, id))?.alternateContacts).toEqual([{ name: "Tina Tenant", relationship: "Tenant", phone: "(918) 555-7788" }]);
      expect((await listContacts(tx, { q: "tina" })).map((r) => r.id)).toEqual([id]);
      expect((await listContacts(tx, { q: "555-7788" })).map((r) => r.id)).toEqual([id]);
      await trashContact(tx, ctx("C"), id);
    });
  });

  it("pins notes for the team, never stage changes, and only inside the organization", async () => {
    const { id } = await withTenant(db, ctx("C"), (tx) =>
      addActivity(tx, ctx("C"), { type: "contact", id: cContact }, { type: "note", body: "Decision maker is the wife; budget 12k" }),
    );
    expect(await withTenant(db, ctx("D"), (tx) => setPinned(tx, ctx("D"), id, true))).toBeNull();
    const teammate: TenantContext = { ...ctx("C"), profileId: orgs.C.teammate, role: "sales" };
    expect(await withTenant(db, teammate, (tx) => setPinned(tx, teammate, id, true))).toMatchObject({ subjectId: cContact });
    await withTenant(db, ctx("C"), async (tx) => {
      const entries = await timeline(tx, { type: "contact", id: cContact });
      expect(entries.find((e) => e.id === id)?.pinned).toBe(true);
      const stage = entries.find((e) => e.type === "status_change")!;
      expect(await setPinned(tx, ctx("C"), stage.id, true)).toBeNull();
    });
  });
});

describe("Duplicate clients", () => {
  it("finds an existing client by email, phone or full name before a second entry is made", async () => {
    const { findDuplicates } = await import("@/lib/crm/contacts");
    await withTenant(db, ctx("C"), async (tx) => {
      const bob = await createContact(tx, ctx("C"), contact({ firstName: "Bob", lastName: "Hope", email: "bob@hope.example", phone: "(405) 555-7000" }), {});
      const find = (over: Partial<{ firstName: string; lastName: string | null; email: string | null; phone: string | null }>) =>
        findDuplicates(tx, { firstName: "Robert", lastName: "Smith", email: null, phone: null, ...over });
      expect(await find({ email: "BOB@hope.example" })).toEqual([{ id: bob, name: "Bob Hope", reason: "same email" }]);
      expect((await find({ phone: "+1 405-555-7000" }))[0]).toMatchObject({ id: bob, reason: "same phone" });
      expect((await find({ firstName: "bob", lastName: "hope" }))[0]).toMatchObject({ id: bob, reason: "same name" });
      expect(await find({})).toEqual([]);
    });
    await withTenant(db, ctx("D"), async (tx) => {
      const { findDuplicates: f } = await import("@/lib/crm/contacts");
      expect(await f(tx, { firstName: "Bob", lastName: "Hope", email: "bob@hope.example", phone: null })).toEqual([]);
    });
  });
});
