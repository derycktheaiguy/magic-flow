import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { jobs, properties } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { previewAudience } from "@/lib/marketing/audiences";
import { createJob, getJob, jobInput, updateJob } from "@/lib/projects/jobs";
import { createProperty, getProperty, jobsAtProperty, listProperties, propertyInput, trashProperty, updateProperty } from "@/lib/properties/properties";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

type K = "T" | "U";
const orgs = {} as Record<K, { org: string; owner: string; landlord: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Prop " + k}, ${"prop-" + k.toLowerCase()}) returning id`;
  const email = `owner@prop-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id, landlord: "" };
  orgs[k].landlord = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({ firstName: "Larry", lastName: "Landlord", email: "larry@example.com", phone: "", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "customer", lifecycleStage: "won", source: "manual", address: { line1: "1 Office Park", city: "Edmond", zip: "73034" }, tags: "" }),
      {},
    ),
  );
}

const job = (k: K, over: Record<string, unknown> = {}) =>
  jobInput.parse({ name: "Roof", contactId: orgs[k].landlord, type: "roof", status: "planning", ownerId: "", contractValue: "", budget: "", startDate: "", targetEndDate: "", description: "", siteAddress: {}, ...over });

beforeAll(async () => {
  await seed("T");
  await seed("U");
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("Properties", () => {
  it("keeps a landlord's many properties under one client, reusing a property for repeat work", async () => {
    await withTenant(db, ctx("T"), async (tx) => {
      const a = (await createJob(tx, ctx("T"), job("T", { siteAddress: { line1: "12 Oak St", city: "Moore", zip: "73160" } })))!;
      const b = (await createJob(tx, ctx("T"), job("T", { name: "Gutters", type: "gutters", siteAddress: { line1: "12  oak st", city: "Moore", zip: "73160-1234" } })))!;
      const c = (await createJob(tx, ctx("T"), job("T", { name: "Siding", type: "siding", siteAddress: { line1: "400 Elm Ave", city: "Norman", zip: "73069" } })))!;
      const [ja, jb, jc] = [await getJob(tx, a), await getJob(tx, b), await getJob(tx, c)];
      expect(ja!.propertyId).toBe(jb!.propertyId); // same house, typed differently
      expect(jc!.propertyId).not.toBe(ja!.propertyId);
      const props = await listProperties(tx, { contactId: orgs.T.landlord });
      expect(props).toHaveLength(2);
      expect(props.find((p) => p.id === ja!.propertyId)).toMatchObject({ jobCount: 2, openJobs: 2 });
      expect((await jobsAtProperty(tx, ja!.propertyId!)).map((j) => j.name).sort()).toEqual(["Gutters", "Roof"]);
    });
  });

  it("starts a job at a chosen property and fills in its address", async () => {
    await withTenant(db, ctx("T"), async (tx) => {
      const p = (await createProperty(
        tx,
        ctx("T"),
        propertyInput.parse({ contactId: orgs.T.landlord, name: "Fourplex on 4th", type: "multi_family", neighborhood: "Westwood", yearBuilt: "1978", accessNotes: "Lockbox 4471", notes: "", address: { line1: "77 W 4th St", city: "Moore", zip: "73160" } }),
      ))!;
      const id = (await createJob(tx, ctx("T"), job("T", { propertyId: p })))!;
      expect(await getJob(tx, id)).toMatchObject({ propertyId: p, siteAddress: { line1: "77 W 4th St", city: "Moore" } });
      expect(await getProperty(tx, p)).toMatchObject({ name: "Fourplex on 4th", yearBuilt: 1978, ownerName: "Larry Landlord" });
      expect(propertyInput.safeParse({ contactId: orgs.T.landlord, type: "rental", yearBuilt: "78", address: {} }).success).toBe(false);
      await updateJob(tx, ctx("T"), id, job("T", { propertyId: "", siteAddress: { line1: "9 New Rd", zip: "73160" } }));
      expect((await getJob(tx, id))!.propertyId).not.toBe(p);
    });
  });

  it("targets lists by neighborhood, property type and where the client owns property", async () => {
    await withTenant(db, ctx("T"), async (tx) => {
      const ids = async (f: object) => (await previewAudience(tx, { channel: "any", ...f })).people.map((x) => x.id);
      expect(await ids({ neighborhoods: ["westwood"] })).toEqual([orgs.T.landlord]);
      expect(await ids({ propertyTypes: ["multi_family"] })).toEqual([orgs.T.landlord]);
      // Lives in Edmond, owns in Norman: a Norman campaign still reaches him.
      expect(await ids({ zips: ["73069"] })).toEqual([orgs.T.landlord]);
      expect(await ids({ cities: ["edmond"] })).toEqual([orgs.T.landlord]);
      expect(await ids({ zips: ["74101"] })).toEqual([]);
    });
  });

  it("keeps properties inside their organization", async () => {
    const [p] = await adminSql`select id from properties where organization_id = ${orgs.T.org} limit 1`;
    await withTenant(db, ctx("U"), async (tx) => {
      expect(await getProperty(tx, p.id)).toBeNull();
      expect(await listProperties(tx, { contactId: orgs.T.landlord })).toHaveLength(0);
      expect(await createJob(tx, ctx("U"), job("U", { propertyId: p.id }))).toBeNull();
      expect(await updateProperty(tx, ctx("U"), p.id, propertyInput.parse({ contactId: orgs.U.landlord, type: "rental", address: {} }))).toBe(false);
      expect(await trashProperty(tx, ctx("U"), p.id)).toBe(false);
      expect(await createProperty(tx, ctx("U"), propertyInput.parse({ contactId: orgs.T.landlord, type: "rental", address: {} }))).toBeNull();
    });
    const code = async (q: Promise<unknown>) => ((await q.then(() => null, (e) => e)) as { cause?: { code?: string } } | null)?.cause?.code;
    const [uJob] = await adminSql`select id from jobs where organization_id = ${orgs.U.org} limit 1`;
    const uJobId = uJob?.id ?? (await withTenant(db, ctx("U"), (tx) => createJob(tx, ctx("U"), job("U"))));
    expect(await code(withTenant(db, ctx("U"), (tx) => tx.update(jobs).set({ propertyId: p.id }).where(eq(jobs.id, uJobId!))))).toBe("23503");
    expect(await code(withTenant(db, ctx("U"), (tx) => tx.insert(properties).values({ organizationId: orgs.T.org, contactId: orgs.T.landlord })))).toBe("42501");
  });

  it("turns a lead into a customer when their first job is booked", async () => {
    await withTenant(db, ctx("T"), async (tx) => {
      const { createContact: make, getContact } = await import("@/lib/crm/contacts");
      const lead = await make(
        tx,
        ctx("T"),
        contactInput.parse({ firstName: "Bob", lastName: "Hope", email: "", phone: "", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "lead", lifecycleStage: "estimating", source: "manual", address: {}, tags: "" }),
        {},
      );
      await createJob(tx, ctx("T"), job("T", { contactId: lead, siteAddress: { line1: "1 Lake Rd", zip: "74344" } }));
      expect(await getContact(tx, lead)).toMatchObject({ type: "customer", lifecycleStage: "won" });
    });
  });
});
