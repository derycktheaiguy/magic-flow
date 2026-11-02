import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listCompanies } from "@/lib/crm/companies";
import { getContact, listContacts } from "@/lib/crm/contacts";
import { timeline } from "@/lib/crm/activities";
import { tagsFor } from "@/lib/crm/tags";
import { parseCsv, readTable, toCsv, decodeCsv } from "@/lib/data/csv";
import { autoMap, getImport, previewImport, runImport, saveMapping, stageFrom, startImport, undoImport } from "@/lib/data/contacts-import";
import * as schema from "@/lib/db/schema";
import { importJobs } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { setStorageForTests, type ObjectStore } from "@/lib/storage";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

const objects = new Map<string, Uint8Array>();
const memory: ObjectStore = {
  async put(key, body) {
    objects.set(key, body);
  },
  async get(key) {
    const b = objects.get(key);
    return b ? { body: new Blob([b as BlobPart]).stream(), size: b.byteLength } : null;
  },
  async remove(key) {
    objects.delete(key);
  },
  async ensureReady() {},
};

type K = "P" | "Q";
const orgs = {} as Record<K, { org: string; owner: string; rep: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Imp " + k}, ${"imp-" + k.toLowerCase()}) returning id`;
  const ids: string[] = [];
  for (const [who, name] of [["owner", "Owner " + k], ["rep", "Zach Jackson"]]) {
    const email = `${who}@imp-${k.toLowerCase()}.test`;
    const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
    await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${name}, ${who === "owner" ? "owner" : "sales"})`;
    ids.push(u.id);
  }
  orgs[k] = { org: org.id, owner: ids[0], rep: ids[1] };
}

const FILE = [
  "First Name,Last Name,Email,Mobile Phone,Company,Address Line1,City,State,Zip,Status,Sales Rep,Tags,Description,Mystery",
  'Mary,Edmonds,mary@example.com,(405) 555-0101,,1308 St George Ave,Moore,OK,73160,Estimating,Zach Jackson,"fence, soffit","Mary and daughter want fence, soffit done.",x',
  "Tony,Lopez,,405-555-0102,Lopez Rentals,2930 N Shartel Ave,Oklahoma City,OK,73118,Paid & Closed,,,siding repair,",
  ",,,,,,,,,,,,,",
  "Bad,Email,not-an-email,,,,,,,,,,,",
  "Mary,Edmonds,MARY@example.com,,,,,,,,,,,",
  ",,,,Acme Supply,,,,,,,,,",
].join("\r\n");

beforeAll(async () => {
  setStorageForTests(memory);
  await seed("P");
  await seed("Q");
});

afterAll(async () => {
  setStorageForTests(null);
  await appSql.end();
  await adminSql.end();
});

describe("CSV", () => {
  it("reads quotes, commas and line breaks inside fields, CRLF and a byte-order mark", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n')).toEqual([["a", "b"], ["x, y", 'say "hi"\nthere']]);
    expect(readTable("a,b\n1,2\n\n3,4\n").lines).toEqual([2, 4]);
    expect(readTable(decodeCsv(new TextEncoder().encode("﻿Name,Name\nA,B"))).headers).toEqual(["Name", "Name (2)"]);
    expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe("Café"); // Windows-1252 from Excel
  });

  it("writes CSV that spreadsheets will not run as formulas, but keeps phone numbers", () => {
    expect(toCsv(["a", "b"], [["=SUM(A1)", "+1 405 555 0101"], ['say "hi"', "@cmd"]])).toBe('﻿a,b\r\n\'=SUM(A1),+1 405 555 0101\r\n"say ""hi""",\'@cmd\r\n');
  });
});

describe("Column matching", () => {
  it("matches common CRM headers and custom fields", () => {
    const m = autoMap(["First Name", "Last Name", "E-mail Address", "Mobile Phone", "Work Phone", "Address Line1", "Zip Code", "Sales Rep", "Roof Age", "Name"], [{ key: "roof_age", label: "Roof age" }]);
    expect(m).toEqual({
      "First Name": "firstName",
      "Last Name": "lastName",
      "E-mail Address": "email",
      "Mobile Phone": "phone",
      "Work Phone": "secondaryPhone",
      "Address Line1": "address.line1",
      "Zip Code": "address.zip",
      "Sales Rep": "owner",
      "Roof Age": "cf:roof_age",
    });
  });

  it("reads other CRMs' statuses into stage and type", () => {
    expect(stageFrom("Paid & Closed")).toEqual({ lifecycleStage: "won", type: "customer" });
    expect(stageFrom("Estimating")).toEqual({ lifecycleStage: "estimating", type: "lead" });
    expect(stageFrom("Lost")).toEqual({ lifecycleStage: "lost", type: "lead" });
    expect(stageFrom("Lead")).toEqual({ lifecycleStage: "new", type: "lead" });
  });
});

describe("Contacts import", () => {
  it("previews, runs, reports errors, and undoes a batch", async () => {
    const id = await withTenant(db, ctx("P"), (tx) => startImport(tx, ctx("P"), "jobnimbus-contacts.csv", new TextEncoder().encode(FILE)));
    const preview = (await withTenant(db, ctx("P"), (tx) => previewImport(tx, id)))!;
    expect(preview.job.rowsTotal).toBe(5); // the blank line is dropped
    expect(preview.counts).toEqual({ create: 3, update: 0, skip: 1, error: 1 });
    // Row numbers count the blank row, so they match what the user sees in a spreadsheet.
    expect(preview.plans.find((p) => p.line === 5)?.reason).toMatch(/not a valid email/);
    expect(preview.plans.find((p) => p.line === 6)?.reason).toBe("Same person as row 2 in this file.");

    const result = await withTenant(db, ctx("P"), (tx) => runImport(tx, ctx("P"), id));
    expect(result).toEqual({ created: 3, updated: 0, skipped: 1, failed: 1 });
    await withTenant(db, ctx("P"), async (tx) => {
      const [mary] = await listContacts(tx, { q: "edmonds" });
      const m = (await getContact(tx, mary.id))!;
      expect(m).toMatchObject({ lifecycleStage: "estimating", ownerId: orgs.P.rep, address: { line1: "1308 St George Ave", city: "Moore", state: "OK", zip: "73160" } });
      expect((await tagsFor(tx, "contact", [mary.id])).get(mary.id)?.sort()).toEqual(["fence", "soffit"]);
      expect((await timeline(tx, { type: "contact", id: mary.id }))[0].body).toBe("Mary and daughter want fence, soffit done.");
      const [tony] = await listContacts(tx, { q: "lopez" });
      expect(tony).toMatchObject({ type: "customer", lifecycleStage: "won", companyName: "Lopez Rentals" });
      expect((await listContacts(tx, { q: "acme" }))[0]).toMatchObject({ firstName: "Acme Supply" });
    });
    const job = (await withTenant(db, ctx("P"), (tx) => getImport(tx, id)))!;
    const report = new TextDecoder().decode(objects.get(job.errorReportKey!)!);
    expect(report).toContain("not-an-email");
    expect(report.split("\r\n")[0]).toContain("Problem");

    // Running twice does nothing.
    expect(await withTenant(db, ctx("P"), (tx) => runImport(tx, ctx("P"), id))).toBeNull();

    expect(await withTenant(db, ctx("P"), (tx) => undoImport(tx, ctx("P"), id))).toBe(true);
    await withTenant(db, ctx("P"), async (tx) => {
      expect(await listContacts(tx)).toHaveLength(0);
      expect(await listCompanies(tx)).toHaveLength(0);
    });
  });

  it("updates matching contacts without blanking them, and undo restores them", async () => {
    const first = await withTenant(db, ctx("P"), (tx) =>
      startImport(tx, ctx("P"), "a.csv", new TextEncoder().encode("Name,Email,Phone,City\nRita Moss,rita@example.com,405-555-0300,Norman")),
    );
    await withTenant(db, ctx("P"), (tx) => runImport(tx, ctx("P"), first));
    const second = await withTenant(db, ctx("P"), (tx) => startImport(tx, ctx("P"), "b.csv", new TextEncoder().encode("Name,Email,Phone,City\nRita Moss,,4055550300,Moore")));
    await withTenant(db, ctx("P"), async (tx) => {
      const job = (await getImport(tx, second))!;
      await saveMapping(tx, second, job.mapping, { match: ["phone"], action: "update" });
      expect((await previewImport(tx, second))!.counts).toEqual({ create: 0, update: 1, skip: 0, error: 0 });
      await runImport(tx, ctx("P"), second);
      const [rita] = await listContacts(tx, { q: "rita" });
      expect(await getContact(tx, rita.id)).toMatchObject({ email: "rita@example.com", address: { city: "Moore" } });
      await undoImport(tx, ctx("P"), second);
      expect(await getContact(tx, rita.id)).toMatchObject({ email: "rita@example.com", address: { city: "Norman" } });
    });
  });

  it("keeps imports inside their organization", async () => {
    const id = await withTenant(db, ctx("P"), (tx) => startImport(tx, ctx("P"), "x.csv", new TextEncoder().encode("Name\nPat One")));
    await withTenant(db, ctx("Q"), async (tx) => {
      expect(await getImport(tx, id)).toBeNull();
      expect(await previewImport(tx, id)).toBeNull();
      expect(await runImport(tx, ctx("Q"), id)).toBeNull();
      expect(await undoImport(tx, ctx("Q"), id)).toBe(false);
      expect(await saveMapping(tx, id, {}, { match: [], action: "skip" })).toBe(false);
    });
    const err = await withTenant(db, ctx("Q"), (tx) =>
      tx.insert(importJobs).values({ organizationId: orgs.Q.org, entity: "contact", fileName: "x", fileKey: `${orgs.P.org}/imports/x.csv` }),
    ).then(
      () => null,
      (e) => e as { cause?: { code?: string } },
    );
    expect(err?.cause?.code).toBe("23514");
  });
});
