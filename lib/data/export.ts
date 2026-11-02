import { and, asc, eq, isNull } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { contactName, label } from "@/lib/crm/shared";
import { companies, contacts, customFieldDefs, jobs, opportunities, pipelineStages, profiles } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { JOB_LABELS, jobNo } from "@/lib/projects/jobs";
import { toCsv } from "./csv";

export const EXPORTS = ["contacts", "companies", "deals", "jobs"] as const;
export type ExportEntity = (typeof EXPORTS)[number];

const addr = (a: Record<string, string | undefined>) => [a.line1 ?? "", a.line2 ?? "", a.city ?? "", a.state ?? "", a.zip ?? ""];
const ADDR = ["Street", "Unit", "City", "State", "ZIP"];
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

async function cfDefs(tx: Tx, entity: "contact" | "company") {
  return tx.select({ key: customFieldDefs.key, label: customFieldDefs.label }).from(customFieldDefs).where(eq(customFieldDefs.entity, entity)).orderBy(asc(customFieldDefs.position));
}
const cfVals = (defs: { key: string }[], v: unknown) => defs.map((d) => {
  const x = (v as Record<string, unknown>)?.[d.key];
  return Array.isArray(x) ? x.join("; ") : (x ?? "");
});

// One CSV per record type, with custom fields as extra columns. Headers read
// back cleanly through our own importer.
export async function exportCsv(tx: Tx, ctx: TenantContext, entity: ExportEntity) {
  let csv: string;
  let count: number;
  if (entity === "contacts") {
    const defs = await cfDefs(tx, "contact");
    const rows = await tx
      .select({ c: contacts, company: companies.name, owner: profiles.fullName })
      .from(contacts)
      .leftJoin(companies, eq(companies.id, contacts.companyId))
      .leftJoin(profiles, eq(profiles.id, contacts.ownerId))
      .where(isNull(contacts.deletedAt))
      .orderBy(asc(contacts.lastName), asc(contacts.firstName));
    csv = toCsv(
      ["First Name", "Last Name", "Email", "Phone", "Other Phone", "Company", ...ADDR, "Type", "Stage", "Source", "Owner", "Other Contact People", "Created", ...defs.map((d) => d.label)],
      rows.map(({ c, company, owner }) => [
        c.firstName,
        c.lastName,
        c.email,
        c.phone,
        c.secondaryPhone,
        company,
        ...addr(c.address),
        label(c.type),
        label(c.lifecycleStage),
        label(c.source),
        owner,
        c.alternateContacts.map((a) => [a.name, a.relationship, a.phone, a.email].filter(Boolean).join(" / ")).join("; "),
        day(c.createdAt),
        ...cfVals(defs, c.customFields),
      ]),
    );
    count = rows.length;
  } else if (entity === "companies") {
    const defs = await cfDefs(tx, "company");
    const rows = await tx.select().from(companies).where(isNull(companies.deletedAt)).orderBy(asc(companies.name));
    csv = toCsv(
      ["Company", "Type", "Phone", "Website", "Industry", ...ADDR, "Notes", "Created", ...defs.map((d) => d.label)],
      rows.map((c) => [c.name, label(c.type), c.phone, c.website, c.industry, ...addr(c.address), c.notes, day(c.createdAt), ...cfVals(defs, c.customFields)]),
    );
    count = rows.length;
  } else if (entity === "deals") {
    const rows = await tx
      .select({ d: opportunities, stage: pipelineStages.name, first: contacts.firstName, last: contacts.lastName, owner: profiles.fullName })
      .from(opportunities)
      .innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
      .innerJoin(contacts, eq(contacts.id, opportunities.contactId))
      .leftJoin(profiles, eq(profiles.id, opportunities.ownerId))
      .where(isNull(opportunities.deletedAt))
      .orderBy(asc(opportunities.createdAt));
    csv = toCsv(
      ["Deal", "Client", "Stage", "Status", "Value", "Win Chance", "Expected Close", "Lost Reason", "Owner", "Created", "Closed"],
      rows.map(({ d, stage, first, last, owner }) => [d.title, contactName({ firstName: first, lastName: last }), stage, label(d.status), d.value, d.probability, d.expectedCloseDate, d.lostReason, owner, day(d.createdAt), day(d.closedAt)]),
    );
    count = rows.length;
  } else {
    const rows = await tx
      .select({ j: jobs, stage: pipelineStages.name, first: contacts.firstName, last: contacts.lastName, owner: profiles.fullName })
      .from(jobs)
      .innerJoin(pipelineStages, eq(pipelineStages.id, jobs.stageId))
      .innerJoin(contacts, eq(contacts.id, jobs.contactId))
      .leftJoin(profiles, eq(profiles.id, jobs.ownerId))
      .where(and(isNull(jobs.deletedAt)))
      .orderBy(asc(jobs.jobNumber));
    csv = toCsv(
      ["Job Number", "Job", "Client", "Type", "Status", "Stage", "Contract Value", "Budget", "Start", "Target Finish", "Finished", ...ADDR, "Project Manager", "Scope", "Created"],
      rows.map(({ j, stage, first, last, owner }) => [
        jobNo(j.jobNumber),
        j.name,
        contactName({ firstName: first, lastName: last }),
        JOB_LABELS[j.type],
        JOB_LABELS[j.status],
        stage,
        j.contractValue,
        j.budget,
        j.startDate,
        j.targetEndDate,
        j.actualEndDate,
        ...addr(j.siteAddress),
        owner,
        j.description,
        day(j.createdAt),
      ]),
    );
    count = rows.length;
  }
  await audit(tx, ctx, "data.export", { type: "export", id: ctx.organizationId }, { entity, rows: count });
  return { csv, count };
}
