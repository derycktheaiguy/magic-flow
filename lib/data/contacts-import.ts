import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { addActivity } from "@/lib/crm/activities";
import { setTags } from "@/lib/crm/tags";
import { companies, contacts, customFieldDefs, importJobs, profiles, type Address, type AlternateContact } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { storage } from "@/lib/storage";
import { decodeCsv, readTable, toCsv } from "./csv";

// Contact fields a CSV column can fill. "cf:<key>" targets a custom field.
export const CONTACT_TARGETS = [
  { key: "fullName", label: "Full name (split into first and last)" },
  { key: "firstName", label: "First name" },
  { key: "lastName", label: "Last name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "secondaryPhone", label: "Other phone" },
  { key: "company", label: "Company (creates it if new)" },
  { key: "address.line1", label: "Street" },
  { key: "address.line2", label: "Unit" },
  { key: "address.city", label: "City" },
  { key: "address.state", label: "State" },
  { key: "address.zip", label: "ZIP" },
  { key: "status", label: "Status or stage (mapped to stage and type)" },
  { key: "source", label: "Lead source" },
  { key: "owner", label: "Owner or sales rep (matched to a user)" },
  { key: "tags", label: "Tags (comma separated)" },
  { key: "note", label: "Notes (added to the timeline)" },
  { key: "alt.name", label: "Other contact person: name" },
  { key: "alt.phone", label: "Other contact person: phone" },
  { key: "alt.email", label: "Other contact person: email" },
] as const;

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

// Header names other CRMs and spreadsheets commonly use. Matching ignores case,
// spaces and punctuation, so "Address Line 1" and "address_line1" both match.
const SYNONYMS: Record<string, string[]> = {
  fullName: ["name", "fullname", "contactname", "displayname", "customername", "clientname", "contact"],
  firstName: ["firstname", "first", "fname", "givenname"],
  lastName: ["lastname", "last", "lname", "surname", "familyname"],
  email: ["email", "emailaddress", "email1", "primaryemail", "workemail", "homeemail"],
  phone: ["phone", "mobilephone", "mobile", "cell", "cellphone", "phonenumber", "primaryphone", "homephone", "phone1", "mainphone"],
  secondaryPhone: ["workphone", "otherphone", "phone2", "secondaryphone", "altphone", "alternatephone", "businessphone", "fax"],
  company: ["company", "companyname", "organization", "business", "account", "accountname"],
  "address.line1": ["address", "addressline1", "street", "streetaddress", "address1", "mailingstreet", "billingstreet"],
  "address.line2": ["addressline2", "address2", "unit", "suite", "apt"],
  "address.city": ["city", "town", "mailingcity", "billingcity"],
  "address.state": ["state", "province", "region", "stateprovince", "mailingstate", "billingstate"],
  "address.zip": ["zip", "zipcode", "postalcode", "postcode", "mailingzip", "billingzip"],
  status: ["status", "stage", "lifecyclestage", "leadstatus", "contactstatus", "workflowstatus"],
  source: ["source", "leadsource", "referralsource", "howdidyouhearaboutus"],
  owner: ["salesrep", "owner", "assignedto", "rep", "contactowner", "salesperson", "estimator"],
  tags: ["tags", "tag", "labels", "categories"],
  note: ["notes", "note", "description", "comments", "details"],
};

export function autoMap(headers: string[], customFields: { key: string; label: string }[] = []) {
  const used = new Set<string>();
  const map: Record<string, string> = {};
  for (const h of headers) {
    const n = norm(h);
    let target = Object.entries(SYNONYMS).find(([k, list]) => !used.has(k) && list.includes(n))?.[0];
    const cf = customFields.find((c) => norm(c.label) === n || norm(c.key) === n);
    if (!target && cf && !used.has(`cf:${cf.key}`)) target = `cf:${cf.key}`;
    if (target) {
      used.add(target);
      map[h] = target;
    }
  }
  // A file with both a full name and first/last columns uses first/last.
  if (Object.values(map).includes("firstName")) for (const [h, t] of Object.entries(map)) if (t === "fullName") delete map[h];
  return map;
}

// Reads another CRM's status into our stage and type.
export function stageFrom(raw: string): { lifecycleStage: string; type: string } | null {
  const s = raw.toLowerCase();
  if (!s) return null;
  if (/past|former|previous/.test(s)) return { lifecycleStage: "won", type: "past_client" };
  if (/lost|dead|declin|cancel|not interested|junk/.test(s)) return { lifecycleStage: "lost", type: "lead" };
  if (/sold|won|approved|signed|contract|in progress|production|complete|paid|closed|invoic|customer|client/.test(s)) return { lifecycleStage: "won", type: "customer" };
  if (/proposal|negotiat|bid|quote sent/.test(s)) return { lifecycleStage: "proposal", type: "lead" };
  if (/estimat|inspect|apointment|appointment|measure/.test(s)) return { lifecycleStage: "estimating", type: "lead" };
  if (/qualif/.test(s)) return { lifecycleStage: "qualified", type: "lead" };
  if (/contacted|follow|attempt/.test(s)) return { lifecycleStage: "contacted", type: "lead" };
  if (/dormant|inactive|cold/.test(s)) return { lifecycleStage: "dormant", type: "lead" };
  return { lifecycleStage: "new", type: "lead" };
}

export function sourceFrom(raw: string) {
  const s = raw.toLowerCase();
  if (!s) return null;
  if (/refer/.test(s)) return "referral";
  if (/chat|website|web|online|google|facebook|form/.test(s)) return "website_chatbot";
  if (/phone|call/.test(s)) return "voice_agent";
  return "other";
}

const digits = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
const lower = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type RowPlan = {
  line: number; // row number in the file, header is 1
  action: "create" | "update" | "skip" | "error";
  reason?: string;
  existingId?: string;
  values: {
    firstName: string;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    secondaryPhone: string | null;
    address: Address;
    lifecycleStage?: string;
    type?: string;
    source?: string;
    ownerId?: string | null;
    customFields: Record<string, string>;
    alternateContacts: AlternateContact[];
  };
  company: string | null;
  tags: string[];
  note: string | null;
  raw: Record<string, string>;
};

type Rule = { match: string[]; action: "skip" | "update" | "create" };

// Works out what each row would do. Pure apart from reading existing records,
// so the dry run and the real run share it.
export async function planContacts(tx: Tx, rows: Record<string, string>[], mapping: Record<string, string>, rule: Rule, lines = rows.map((_, i) => i + 2)) {
  const [existing, people] = await Promise.all([
    tx
      .select({ id: contacts.id, email: contacts.email, phone: contacts.phone, firstName: contacts.firstName, lastName: contacts.lastName, line1: sql<string | null>`${contacts.address}->>'line1'` })
      .from(contacts)
      .where(isNull(contacts.deletedAt)),
    tx.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.isActive, true)),
  ]);
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  const byNameAddr = new Map<string, string>();
  const nameAddr = (f: string, l: string | null, a: string | null | undefined) => (a ? `${lower(f)} ${lower(l)}|${lower(a)}` : "");
  const index = (id: string, email: string | null, phone: string | null, key: string) => {
    if (email) byEmail.set(lower(email), id);
    if (digits(phone).length >= 7) byPhone.set(digits(phone), id);
    if (key) byNameAddr.set(key, id);
  };
  for (const c of existing) index(c.id, c.email, c.phone, nameAddr(c.firstName, c.lastName, c.line1));
  const person = (v: string) => people.find((p) => lower(p.fullName) === lower(v) || lower(p.email) === lower(v))?.id ?? null;

  const plans: RowPlan[] = rows.map((raw, i) => {
    const get = (target: string) =>
      Object.entries(mapping)
        .filter(([, t]) => t === target)
        .map(([h]) => raw[h] ?? "")
        .find((v) => v !== "") ?? "";
    let firstName = get("firstName");
    let lastName = get("lastName") || null;
    const full = get("fullName");
    if (!firstName && full) {
      // "Lopez, Tony" or "Tony Lopez"
      const [a, b] = full.includes(",") ? full.split(",").map((s) => s.trim()).reverse() : [full.split(/\s+/)[0], full.split(/\s+/).slice(1).join(" ")];
      firstName = a;
      lastName = b || lastName;
    }
    const email = lower(get("email")) || null;
    const address: Address = {};
    for (const k of ["line1", "line2", "city", "state", "zip"] as const) {
      const v = get(`address.${k}`);
      if (v) address[k] = v.slice(0, 200);
    }
    const status = stageFrom(get("status"));
    const customFields: Record<string, string> = {};
    for (const [h, t] of Object.entries(mapping)) if (t.startsWith("cf:") && raw[h]) customFields[t.slice(3)] = raw[h];
    const alt = { name: get("alt.name"), phone: get("alt.phone"), email: lower(get("alt.email")) };
    const values: RowPlan["values"] = {
      firstName: firstName.slice(0, 100),
      lastName: lastName?.slice(0, 100) ?? null,
      email,
      phone: get("phone").slice(0, 40) || null,
      secondaryPhone: get("secondaryPhone").slice(0, 40) || null,
      address,
      ...(status ?? {}),
      ...(sourceFrom(get("source")) ? { source: sourceFrom(get("source"))! } : {}),
      ...(get("owner") ? { ownerId: person(get("owner")) } : {}),
      customFields,
      alternateContacts: alt.name ? [Object.fromEntries(Object.entries(alt).filter(([, v]) => v)) as AlternateContact] : [],
    };
    const plan: RowPlan = {
      line: lines[i],
      action: "create",
      values,
      company: get("company").slice(0, 160) || null,
      tags: [...new Set(get("tags").split(/[,;|]/).map((t) => t.trim()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 40)),
      note: get("note").slice(0, 10000) || null,
      raw,
    };
    if (!firstName) {
      // A company-only row still makes a contact named after the company.
      if (plan.company) values.firstName = plan.company.slice(0, 100);
      else return { ...plan, action: "error", reason: "No name in this row." };
    }
    if (email && !EMAIL.test(email)) return { ...plan, action: "error", reason: `"${email}" is not a valid email.` };
    if (alt.email && !EMAIL.test(alt.email)) return { ...plan, action: "error", reason: `"${alt.email}" is not a valid email.` };

    const key = nameAddr(values.firstName, values.lastName, address.line1);
    const match =
      (rule.match.includes("email") && email && byEmail.get(email)) ||
      (rule.match.includes("phone") && digits(values.phone).length >= 7 && byPhone.get(digits(values.phone))) ||
      (rule.match.includes("name_address") && key && byNameAddr.get(key)) ||
      undefined;
    if (match && rule.action !== "create") {
      if (match.startsWith("row:")) return { ...plan, action: "skip", reason: `Same person as row ${match.slice(4)} in this file.` };
      return { ...plan, action: rule.action, existingId: match, reason: rule.action === "skip" ? "Already in Magic Flow." : undefined };
    }
    // Later rows in the same file match this one.
    index(`row:${lines[i]}`, email, values.phone, key);
    return plan;
  });
  return plans;
}

export const summarize = (plans: RowPlan[]) => ({
  create: plans.filter((p) => p.action === "create").length,
  update: plans.filter((p) => p.action === "update").length,
  skip: plans.filter((p) => p.action === "skip").length,
  error: plans.filter((p) => p.action === "error").length,
});

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 20000;

// Stores the uploaded file and starts an import with a best-guess mapping.
export async function startImport(tx: Tx, ctx: TenantContext, fileName: string, bytes: Uint8Array) {
  const { headers, rows } = readTable(decodeCsv(bytes));
  if (!headers.length) throw new ImportError("That file has no header row.");
  if (!rows.length) throw new ImportError("That file has a header but no rows.");
  if (rows.length > MAX_IMPORT_ROWS) throw new ImportError(`Up to ${MAX_IMPORT_ROWS.toLocaleString()} rows per file. Split it and import in parts.`);
  const defs = await tx.select({ key: customFieldDefs.key, label: customFieldDefs.label }).from(customFieldDefs).where(eq(customFieldDefs.entity, "contact"));
  const id = crypto.randomUUID();
  const fileKey = `${ctx.organizationId}/imports/${id}.csv`;
  await tx.insert(importJobs).values({
    id,
    organizationId: ctx.organizationId,
    entity: "contact",
    fileName: fileName.slice(-200),
    fileKey,
    headers,
    mapping: autoMap(headers, defs),
    rowsTotal: rows.length,
    createdBy: ctx.profileId,
  });
  const store = storage();
  await store.ensureReady();
  await store.put(fileKey, bytes, "text/csv");
  await audit(tx, ctx, "import.upload", { type: "import", id }, { fileName, rows: rows.length });
  return id;
}

export class ImportError extends Error {}

async function readFile(key: string) {
  const obj = await storage().get(key);
  if (!obj) throw new ImportError("The uploaded file is missing. Upload it again.");
  return readTable(decodeCsv(new Uint8Array(await new Response(obj.body).arrayBuffer())));
}

export const getImport = async (tx: Tx, id: string) => (await tx.select().from(importJobs).where(eq(importJobs.id, id)))[0] ?? null;

export async function previewImport(tx: Tx, id: string) {
  const job = await getImport(tx, id);
  if (!job) return null;
  const { rows, lines } = await readFile(job.fileKey);
  const plans = await planContacts(tx, rows, job.mapping, job.dedupeRule, lines);
  return { job, plans, counts: summarize(plans), sample: rows.slice(0, 5) };
}

export async function saveMapping(tx: Tx, id: string, mapping: Record<string, string>, rule: Rule) {
  const rows = await tx
    .update(importJobs)
    .set({ mapping, dedupeRule: rule, status: "mapped", updatedAt: new Date() })
    .where(and(eq(importJobs.id, id), inArray(importJobs.status, ["uploaded", "mapped"])))
    .returning({ id: importJobs.id });
  return rows.length > 0;
}

// Runs the import in one transaction: all rows land, or none do.
export async function runImport(tx: Tx, ctx: TenantContext, id: string) {
  const job = await getImport(tx, id);
  if (!job || !["uploaded", "mapped"].includes(job.status)) return null;
  const { rows, lines } = await readFile(job.fileKey);
  const plans = await planContacts(tx, rows, job.mapping, job.dedupeRule, lines);
  const companyIds = new Map<string, string>();
  for (const c of await tx.select({ id: companies.id, name: companies.name }).from(companies).where(isNull(companies.deletedAt))) companyIds.set(lower(c.name), c.id);
  const companyFor = async (name: string | null) => {
    if (!name) return null;
    const known = companyIds.get(lower(name));
    if (known) return known;
    const [row] = await tx.insert(companies).values({ organizationId: ctx.organizationId, name, importBatchId: id }).returning({ id: companies.id });
    companyIds.set(lower(name), row.id);
    return row.id;
  };

  const snapshot: Record<string, unknown>[] = [];
  let created = 0;
  let updated = 0;
  for (const p of plans) {
    if (p.action === "create") {
      const v = p.values;
      const [row] = await tx
        .insert(contacts)
        .values({
          organizationId: ctx.organizationId,
          firstName: v.firstName,
          lastName: v.lastName,
          email: v.email,
          phone: v.phone,
          secondaryPhone: v.secondaryPhone,
          address: v.address,
          alternateContacts: v.alternateContacts,
          lifecycleStage: (v.lifecycleStage ?? "new") as "new",
          type: (v.type ?? "lead") as "lead",
          source: (v.source ?? "import") as "import",
          ownerId: v.ownerId ?? ctx.profileId,
          companyId: await companyFor(p.company),
          customFields: v.customFields,
          importBatchId: id,
        })
        .returning({ id: contacts.id });
      if (p.tags.length) await setTags(tx, ctx, { type: "contact", id: row.id }, p.tags);
      if (p.note) await addActivity(tx, ctx, { type: "contact", id: row.id }, { type: "note", body: p.note, metadata: { importId: id } });
      created++;
    } else if (p.action === "update" && p.existingId) {
      const [before] = await tx.select().from(contacts).where(eq(contacts.id, p.existingId));
      snapshot.push(before);
      const v = p.values;
      // Only fill what the file has; never blank out existing data.
      const patch = Object.fromEntries(
        Object.entries({
          lastName: v.lastName,
          email: v.email,
          phone: v.phone,
          secondaryPhone: v.secondaryPhone,
          lifecycleStage: v.lifecycleStage,
          type: v.type,
          source: v.source,
          ownerId: v.ownerId ?? undefined,
        }).filter(([, x]) => x != null && x !== ""),
      );
      await tx
        .update(contacts)
        .set({
          ...patch,
          address: Object.keys(v.address).length ? { ...before.address, ...v.address } : before.address,
          customFields: { ...(before.customFields as object), ...v.customFields },
          alternateContacts: v.alternateContacts.length ? [...before.alternateContacts, ...v.alternateContacts].slice(0, 6) : before.alternateContacts,
          companyId: (await companyFor(p.company)) ?? before.companyId,
          updatedAt: new Date(),
        })
        .where(eq(contacts.id, p.existingId));
      if (p.note) await addActivity(tx, ctx, { type: "contact", id: p.existingId }, { type: "note", body: p.note, metadata: { importId: id } });
      updated++;
    }
  }

  const failed = plans.filter((p) => p.action === "error");
  const store = storage();
  let errorReportKey: string | null = null;
  if (failed.length) {
    const headers = [...job.headers, "Line", "Problem"];
    errorReportKey = `${ctx.organizationId}/imports/${id}-errors.csv`;
    await store.put(errorReportKey, new TextEncoder().encode(toCsv(headers, failed.map((p) => [...job.headers.map((h) => p.raw[h]), p.line, p.reason]))), "text/csv");
  }
  let snapshotKey: string | null = null;
  if (snapshot.length) {
    snapshotKey = `${ctx.organizationId}/imports/${id}-snapshot.json`;
    await store.put(snapshotKey, new TextEncoder().encode(JSON.stringify(snapshot)), "application/json");
  }
  await tx
    .update(importJobs)
    .set({
      status: "done",
      rowsCreated: created,
      rowsUpdated: updated,
      rowsSkipped: plans.filter((p) => p.action === "skip").length,
      rowsFailed: failed.length,
      errorReportKey,
      snapshotKey,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(importJobs.id, id));
  await audit(tx, ctx, "import.run", { type: "import", id }, { created, updated, failed: failed.length });
  return { created, updated, skipped: plans.filter((p) => p.action === "skip").length, failed: failed.length };
}

// Undoes a finished import: created contacts and companies go to the trash and
// updated contacts get their earlier values back.
export async function undoImport(tx: Tx, ctx: TenantContext, id: string) {
  const job = await getImport(tx, id);
  if (!job || job.status !== "done") return false;
  const now = new Date();
  const trashed = await tx
    .update(contacts)
    .set({ deletedAt: now })
    .where(and(eq(contacts.importBatchId, id), isNull(contacts.deletedAt)))
    .returning({ id: contacts.id });
  await tx.update(companies).set({ deletedAt: now }).where(and(eq(companies.importBatchId, id), isNull(companies.deletedAt)));
  if (job.snapshotKey) {
    const obj = await storage().get(job.snapshotKey);
    const before = obj ? (JSON.parse(await new Response(obj.body).text()) as (typeof contacts.$inferSelect)[]) : [];
    for (const b of before)
      await tx
        .update(contacts)
        .set({
          lastName: b.lastName,
          email: b.email,
          phone: b.phone,
          secondaryPhone: b.secondaryPhone,
          address: b.address,
          alternateContacts: b.alternateContacts,
          lifecycleStage: b.lifecycleStage,
          type: b.type,
          source: b.source,
          ownerId: b.ownerId,
          companyId: b.companyId,
          customFields: b.customFields,
          updatedAt: now,
        })
        .where(eq(contacts.id, b.id));
  }
  await tx.update(importJobs).set({ status: "rolled_back", rolledBackAt: now, updatedAt: now }).where(eq(importJobs.id, id));
  await audit(tx, ctx, "import.undo", { type: "import", id }, { trashed: trashed.length });
  return true;
}

export const recentImports = (tx: Tx) => tx.select().from(importJobs).orderBy(sql`${importJobs.createdAt} desc`).limit(20);
