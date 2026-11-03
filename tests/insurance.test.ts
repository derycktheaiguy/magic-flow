import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { adjusters, companies, contacts, jobs } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { previewAudience } from "@/lib/marketing/audiences";
import { applyInsurance, claimFor, claimsForContact, insuranceFromForm, insuranceOptions } from "@/lib/projects/insurance";
import { createJob, getJob, jobInput } from "@/lib/projects/jobs";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

type K = "V" | "W";
const orgs = {} as Record<K, { org: string; owner: string; client: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Ins " + k}, ${"ins-" + k.toLowerCase()}) returning id`;
  const email = `owner@ins-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id, client: "" };
  orgs[k].client = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({ firstName: "Hannah", lastName: "Hail", email: "", phone: "", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "customer", lifecycleStage: "won", source: "manual", address: { line1: "5 Storm Ln", city: "Moore", zip: "73160" }, tags: "" }),
      {},
    ),
  );
}

const job = (k: K, over: Record<string, unknown> = {}) =>
  jobInput.parse({ name: "Hail roof", contactId: orgs[k].client, type: "insurance_roof", status: "planning", ownerId: "", contractValue: "", budget: "", startDate: "", targetEndDate: "", description: "", siteAddress: { line1: "5 Storm Ln", city: "Moore", zip: "73160" }, ...over });

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

const claimForm = (over: Record<string, string> = {}) =>
  insuranceFromForm(
    form({
      paymentMethod: "insurance",
      carrierName: "State Farm",
      claimNumber: "36-1234-X99",
      deductible: "$1,500",
      settlementBasis: "rcv",
      dateOfLoss: "2026-05-14",
      "adj.field.name": "Frank Field",
      "adj.field.phone": "405-555-0101",
      "adj.desk.name": "Dana Desk",
      "adj.desk.phone": "800-555-0199",
      "adj.desk.phoneExt": "4417",
      "adj.desk.email": "dana@carrier.example",
      ...over,
    }),
  );

beforeAll(async () => {
  await seed("V");
  await seed("W");
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("Insurance claims", () => {
  it("saves the claim and adjusters on a job, separate from the client's contacts", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const id = (await createJob(tx, ctx("V"), job("V")))!;
      const parsed = claimForm();
      expect(parsed.success).toBe(true);
      await applyInsurance(tx, ctx("V"), id, parsed.data!);
      const j = (await getJob(tx, id))!;
      expect(j).toMatchObject({ paymentMethod: "insurance", claimNumber: "36-1234-X99", deductible: "1500.00", settlementBasis: "rcv", dateOfLoss: "2026-05-14" });
      const claim = await claimFor(tx, j);
      expect(claim.carrier?.name).toBe("State Farm");
      expect(claim.desk).toMatchObject({ name: "Dana Desk", phoneExt: "4417", email: "dana@carrier.example" });
      expect(claim.supervisor).toBeNull();
      // The carrier is a company record, the adjusters their own records.
      const [carrier] = await tx.select().from(companies).where(eq(companies.id, j.carrierId!));
      expect(carrier.type).toBe("insurance_carrier");
      const [client] = await tx.select({ alt: contacts.alternateContacts }).from(contacts).where(eq(contacts.id, orgs.V.client));
      expect(client.alt).toEqual([]);
      expect((await claimsForContact(tx, orgs.V.client)).map((c) => c.claimNumber)).toEqual(["36-1234-X99"]);
    });
  });

  it("reuses the same carrier and adjuster on the next claim and keeps edits in one place", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const id = (await createJob(tx, ctx("V"), job("V", { name: "Hail siding", type: "siding" })))!;
      await applyInsurance(tx, ctx("V"), id, claimForm({ carrierName: "state farm", claimNumber: "36-9999", "adj.field.name": "", "adj.field.phone": "", "adj.desk.name": "dana desk", "adj.desk.phone": "800-555-0123" }).data!);
      const { carriers, adjusters: saved } = await insuranceOptions(tx);
      expect(carriers.map((c) => c.name)).toEqual(["State Farm"]);
      expect(saved.map((a) => a.name).sort()).toEqual(["Frank Field", "dana desk"]);
      // The first job's desk adjuster shows the corrected number too.
      const claims = await claimsForContact(tx, orgs.V.client);
      expect(claims.map((c) => c.desk?.phone)).toEqual(["800-555-0123", "800-555-0123"]);
      expect(claims[0].field).toBeNull();
    });
  });

  it("rejects bad amounts and emails with the field that needs fixing", () => {
    const bad = claimForm({ deductible: "lots", "adj.desk.email": "dana-at-carrier" });
    expect(bad.success).toBe(false);
    const paths = bad.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["deductible", "desk.email"]));
    expect(claimForm({ paymentMethod: "barter" }).success).toBe(false);
  });

  it("files the job's neighborhood on its property for marketing lists", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const id = (await createJob(tx, ctx("V"), job("V", { name: "Gutters", siteAddress: { line1: "88 Creek Rd", city: "Norman", zip: "73069" }, neighborhood: "Brookhaven" })))!;
      expect((await getJob(tx, id))!.neighborhood).toBe("Brookhaven");
      const people = (await previewAudience(tx, { channel: "any", neighborhoods: ["brookhaven"] })).people.map((p) => p.id);
      expect(people).toEqual([orgs.V.client]);
    });
  });

  it("keeps adjusters and claims inside their own organization", async () => {
    const id = await withTenant(db, ctx("W"), async (tx) => {
      expect(await tx.select().from(adjusters)).toEqual([]);
      expect(await claimsForContact(tx, orgs.V.client)).toEqual([]);
      expect((await insuranceOptions(tx)).carriers).toEqual([]);
      return (await createJob(tx, ctx("W"), job("W")))!;
    });
    // Pointing a job at another organization's adjuster is refused by the database.
    const [other] = await adminSql`select id from adjusters where organization_id = ${orgs.V.org} limit 1`;
    await expect(
      withTenant(db, ctx("W"), (tx) => tx.update(jobs).set({ deskAdjusterId: other.id }).where(eq(jobs.id, id))),
    ).rejects.toThrow();
  });
});
