import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { documents } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { addDocument, checkFile, filesPanelData, getDocument, listDocuments, safeFileName, subjectExists, trashDocument, updateDocument } from "@/lib/documents/vault";
import { setStorageForTests, type ObjectStore } from "@/lib/storage";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

// In-memory stand-in for S3 so tests do not need the storage container.
const objects = new Map<string, Uint8Array>();
let failPuts = false;
const memory: ObjectStore = {
  async put(key, body) {
    if (failPuts) throw new Error("storage down");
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

type K = "G" | "H";
const orgs = {} as Record<K, { org: string; owner: string; contact: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });
const bytes = (s: string) => new TextEncoder().encode(s);

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Docs " + k}, ${"docs-" + k.toLowerCase()}) returning id`;
  const email = `owner@docs-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id, contact: "" };
  orgs[k].contact = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({
        firstName: "Pat",
        lastName: k,
        email: "",
        phone: "",
        secondaryPhone: "",
        alternateContacts: [],
        companyId: "",
        ownerId: "",
        type: "lead",
        lifecycleStage: "new",
        source: "manual",
        address: {},
        tags: "",
      }),
      {},
    ),
  );
}

beforeAll(async () => {
  setStorageForTests(memory);
  await seed("G");
  await seed("H");
});

afterAll(async () => {
  setStorageForTests(null);
  await appSql.end();
  await adminSql.end();
});

describe("Document vault isolation", () => {
  it("keeps files inside their organization", async () => {
    const id = await withTenant(db, ctx("G"), (tx) =>
      addDocument(tx, ctx("G"), { type: "contact", id: orgs.G.contact }, { name: "roof.jpg", bytes: bytes("jpeg") }),
    );
    const doc = await withTenant(db, ctx("G"), (tx) => getDocument(tx, id));
    expect(doc).toMatchObject({ docType: "photo", mimeType: "image/jpeg", sizeBytes: 4 });
    expect(doc!.storageKey.startsWith(`${orgs.G.org}/contact/${orgs.G.contact}/`)).toBe(true);
    expect(objects.has(doc!.storageKey)).toBe(true);
    await withTenant(db, ctx("H"), async (tx) => {
      expect(await getDocument(tx, id)).toBeNull();
      expect(await listDocuments(tx, [{ type: "contact", id: orgs.G.contact }])).toHaveLength(0);
      expect(await updateDocument(tx, ctx("H"), id, { docType: "contract" })).toBeNull();
      expect(await trashDocument(tx, ctx("H"), id)).toBeNull();
    });
  });

  it("refuses attaching to another organization's records", async () => {
    await withTenant(db, ctx("H"), async (tx) => {
      expect(await subjectExists(tx, { type: "contact", id: orgs.G.contact })).toBe(false);
      expect(await subjectExists(tx, { type: "contact", id: orgs.H.contact })).toBe(true);
    });
  });

  it("will not store a row whose file key points into another organization", async () => {
    const err = await withTenant(db, ctx("H"), (tx) =>
      tx.insert(documents).values({
        organizationId: orgs.H.org,
        subjectType: "contact",
        subjectId: orgs.H.contact,
        storageKey: `${orgs.G.org}/contact/x/y/file.pdf`,
        fileName: "file.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1,
      }),
    ).then(() => null, (e) => e as { cause?: { code?: string } });
    expect(err?.cause?.code).toBe("23514");
    const rls = await withTenant(db, ctx("H"), (tx) =>
      tx.insert(documents).values({
        organizationId: orgs.G.org,
        subjectType: "contact",
        subjectId: orgs.G.contact,
        storageKey: `${orgs.G.org}/x.pdf`,
        fileName: "x.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1,
      }),
    ).then(() => null, (e) => e as { cause?: { code?: string } });
    expect(rls?.cause?.code).toBe("42501");
  });
});

describe("Document vault rules", () => {
  it("allows job files and refuses anything a browser could run", () => {
    expect(checkFile("Contract.PDF", 10)).toEqual({ ok: true, mime: "application/pdf" });
    expect(checkFile("plan.dwg", 10).ok).toBe(true);
    expect(checkFile("page.html", 10).ok).toBe(false);
    expect(checkFile("logo.svg", 10).ok).toBe(false);
    expect(checkFile("noext", 10).ok).toBe(false);
    expect(checkFile("big.jpg", 51 * 1024 * 1024).ok).toBe(false);
    expect(safeFileName('../../etc/"passwd".pdf')).toBe("....etcpasswd.pdf");
  });

  it("rolls back the record when storage fails", async () => {
    failPuts = true;
    await expect(
      withTenant(db, ctx("G"), (tx) => addDocument(tx, ctx("G"), { type: "contact", id: orgs.G.contact }, { name: "lost.pdf", bytes: bytes("x") })),
    ).rejects.toThrow();
    failPuts = false;
    const files = await withTenant(db, ctx("G"), (tx) => filesPanelData(tx, { type: "contact", id: orgs.G.contact }));
    expect(files.map((f) => f.fileName)).toEqual(["roof.jpg"]);
  });

  it("labels related files and hides trashed ones", async () => {
    await withTenant(db, ctx("G"), async (tx) => {
      const [doc] = await listDocuments(tx, [{ type: "contact", id: orgs.G.contact }]);
      const shown = await filesPanelData(tx, { type: "opportunity", id: crypto.randomUUID() }, [{ subject: { type: "contact", id: orgs.G.contact }, from: "Pat G" }]);
      expect(shown[0]).toMatchObject({ id: doc.id, from: "Pat G" });
      expect(await trashDocument(tx, ctx("G"), doc.id)).toMatchObject({ subjectId: orgs.G.contact });
      expect(await listDocuments(tx, [{ type: "contact", id: orgs.G.contact }])).toHaveLength(0);
    });
  });
});
