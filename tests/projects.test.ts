import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, dealInput, ensureBoard, moveDeal, stagesOf } from "@/lib/boards/deals";
import { timeline } from "@/lib/crm/activities";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { jobs, tasks } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { todayISO } from "@/lib/format";
import {
  addPhase,
  createJob,
  createJobFromDeal,
  getJob,
  jobInput,
  listJobs,
  moveJob,
  phasesOf,
  removePhase,
  setPhaseStatus,
  trashJob,
  updateJob,
} from "@/lib/projects/jobs";
import { bucket, createTask, myOpenTasks, setTaskDone, taskInput, tasksFor, trashTask } from "@/lib/projects/tasks";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

type K = "J" | "L";
const orgs = {} as Record<K, { org: string; owner: string; contact: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Jobs " + k}, ${"jobs-" + k.toLowerCase()}) returning id`;
  const email = `owner@jobs-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id, contact: "" };
  orgs[k].contact = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({
        firstName: "Kim",
        lastName: "Build " + k,
        email: "",
        phone: "",
        secondaryPhone: "",
        alternateContacts: [],
        companyId: "",
        ownerId: "",
        type: "customer",
        lifecycleStage: "won",
        source: "manual",
        address: { line1: "12 Oak St", city: "Moore", state: "OK" },
        tags: "",
      }),
      {},
    ),
  );
}

const job = (k: K, over: Record<string, unknown> = {}) =>
  jobInput.parse({
    name: "Kitchen remodel",
    contactId: orgs[k].contact,
    type: "remodel",
    status: "planning",
    ownerId: "",
    contractValue: "$48,000",
    budget: "36000",
    startDate: "",
    targetEndDate: "",
    description: "",
    siteAddress: { line1: "12 Oak St", city: "Moore" },
    ...over,
  });
const task = (over: Record<string, string> = {}) => taskInput.parse({ title: "Order cabinets", dueDate: "", assigneeId: "", priority: "normal", phaseId: "", ...over });
const code = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as { cause?: { code?: string } } | null)?.cause?.code;

beforeAll(async () => {
  await seed("J");
  await seed("L");
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("Projects tenant isolation", () => {
  it("keeps jobs, phases and tasks inside their organization", async () => {
    const id = (await withTenant(db, ctx("J"), (tx) => createJob(tx, ctx("J"), job("J"))))!;
    const tid = await withTenant(db, ctx("J"), (tx) => createTask(tx, ctx("J"), { type: "job", id }, task()));
    await withTenant(db, ctx("L"), async (tx) => {
      expect(await getJob(tx, id)).toBeNull();
      expect(await listJobs(tx)).toHaveLength(0);
      expect(await phasesOf(tx, id)).toHaveLength(0);
      expect(await tasksFor(tx, { type: "job", id })).toHaveLength(0);
      expect(await updateJob(tx, ctx("L"), id, job("L", { name: "Hijack" }))).toBe(false);
      expect((await moveJob(tx, ctx("L"), id, crypto.randomUUID())).ok).toBe(false);
      expect(await trashJob(tx, ctx("L"), id)).toBe(false);
      expect(await setTaskDone(tx, ctx("L"), tid!, true)).toBeNull();
      expect(await createTask(tx, ctx("L"), { type: "job", id }, task())).toBeNull();
      expect(await addPhase(tx, ctx("L"), id, "Sneaky")).toBeNull();
    });
  });

  it("refuses rows that point into another organization", async () => {
    const lJob = (await withTenant(db, ctx("L"), (tx) => createJob(tx, ctx("L"), job("L"))))!;
    const [lPhase] = await withTenant(db, ctx("L"), (tx) => phasesOf(tx, lJob));
    expect(await withTenant(db, ctx("J"), (tx) => createJob(tx, ctx("J"), job("J", { contactId: orgs.L.contact })))).toBeNull();
    const [jJob] = await adminSql`select id, pipeline_id, stage_id from jobs where organization_id = ${orgs.J.org} limit 1`;
    const [lStage] = await adminSql`select pipeline_id, stage_id from jobs where id = ${lJob}`;
    expect(
      await code(withTenant(db, ctx("J"), (tx) => tx.update(jobs).set({ pipelineId: lStage.pipeline_id, stageId: lStage.stage_id }).where(eq(jobs.id, jJob.id)))),
    ).toBe("23503");
    expect(
      await code(
        withTenant(db, ctx("J"), (tx) =>
          tx.insert(tasks).values({ organizationId: orgs.J.org, subjectType: "job", subjectId: jJob.id, title: "x", phaseId: lPhase.id }),
        ),
      ),
    ).toBe("23503");
    expect(
      await code(withTenant(db, ctx("J"), (tx) => tx.insert(tasks).values({ organizationId: orgs.L.org, subjectType: "job", subjectId: lJob, title: "x" }))),
    ).toBe("42501");
  });
});

describe("Jobs", () => {
  it("numbers jobs per organization and starts them with trade phases", async () => {
    await withTenant(db, ctx("J"), async (tx) => {
      const a = (await createJob(tx, ctx("J"), job("J", { type: "roof", name: "Roof" })))!;
      const b = (await createJob(tx, ctx("J"), job("J", { name: "Deck" })))!;
      const [ja, jb] = [await getJob(tx, a), await getJob(tx, b)];
      expect(jb!.jobNumber).toBe(ja!.jobNumber + 1);
      expect((await phasesOf(tx, a)).map((p) => p.name)).toEqual(["Tear-off", "Dry-in", "Shingles and flashing", "Cleanup and final inspection"]);
      expect(ja!.contractValue).toBe("48000.00");
      expect((await listJobs(tx, { q: `J-${ja!.jobNumber}` })).map((j) => j.id)).toEqual([a]);
      expect((await listJobs(tx, { q: "oak st" })).length).toBeGreaterThan(1);
    });
  });

  it("completes a job on the last stage and reopens it when moved back", async () => {
    await withTenant(db, ctx("J"), async (tx) => {
      const id = (await createJob(tx, ctx("J"), job("J")))!;
      const stages = await stagesOf(tx, (await getJob(tx, id))!.pipelineId);
      const done = stages.find((s) => s.isWon)!;
      await moveJob(tx, ctx("J"), id, done.id);
      expect(await getJob(tx, id)).toMatchObject({ status: "complete", actualEndDate: todayISO(), stageName: "Complete" });
      await moveJob(tx, ctx("J"), id, stages[3].id);
      expect(await getJob(tx, id)).toMatchObject({ status: "in_progress", actualEndDate: null });
      expect((await timeline(tx, { type: "job", id }))[0]).toMatchObject({ body: "Complete → In progress" });
    });
  });

  it("turns a won deal into one job, carrying the client, value and address", async () => {
    await withTenant(db, ctx("J"), async (tx) => {
      const pipeline = await ensureBoard(tx, ctx("J"), "sales");
      const stages = await stagesOf(tx, pipeline);
      const deal = (await createDeal(
        tx,
        ctx("J"),
        dealInput.parse({ title: "Siding", contactId: orgs.J.contact, pipelineId: pipeline, stageId: stages[0].id, ownerId: "", value: "9000", probability: "", expectedCloseDate: "", lostReason: "" }),
      ))!;
      await moveDeal(tx, ctx("J"), deal, stages.find((s) => s.isWon)!.id);
      const id = (await createJobFromDeal(tx, ctx("J"), deal))!;
      expect(await createJobFromDeal(tx, ctx("J"), deal)).toBe(id);
      expect(await getJob(tx, id)).toMatchObject({ name: "Siding", contractValue: "9000.00", opportunityId: deal, contactId: orgs.J.contact });
      expect((await getJob(tx, id))!.siteAddress).toMatchObject({ line1: "12 Oak St", city: "Moore" });
    });
  });

  it("tracks phase progress and keeps tasks when a phase is removed", async () => {
    await withTenant(db, ctx("J"), async (tx) => {
      const id = (await createJob(tx, ctx("J"), job("J")))!;
      const [first] = await phasesOf(tx, id);
      const t = (await createTask(tx, ctx("J"), { type: "job", id }, task({ phaseId: first.id })))!;
      await setPhaseStatus(tx, ctx("J"), first.id, "done");
      const [p] = await phasesOf(tx, id);
      expect(p).toMatchObject({ status: "done", startDate: todayISO(), endDate: todayISO() });
      await removePhase(tx, first.id);
      const [kept] = await tasksFor(tx, { type: "job", id });
      expect(kept).toMatchObject({ id: t, phaseId: null });
      const other = (await createJob(tx, ctx("J"), job("J")))!;
      const [otherPhase] = await phasesOf(tx, other);
      expect(await createTask(tx, ctx("J"), { type: "job", id }, task({ phaseId: otherPhase.id }))).toBeNull();
    });
  });
});

describe("Tasks", () => {
  it("lists my open tasks with the record they belong to, and completes them", async () => {
    await withTenant(db, ctx("J"), async (tx) => {
      const t = (await createTask(tx, ctx("J"), { type: "contact", id: orgs.J.contact }, task({ title: "Call about colors", dueDate: "2020-01-01", priority: "high" })))!;
      const mine = await myOpenTasks(tx, orgs.J.owner);
      expect(mine[0]).toMatchObject({ id: t, subjectLabel: "Kim Build J", priority: "high" });
      expect(mine.some((m) => m.subjectLabel.startsWith("J-"))).toBe(true);
      await setTaskDone(tx, ctx("J"), t, true);
      expect((await myOpenTasks(tx, orgs.J.owner)).some((m) => m.id === t)).toBe(false);
      expect((await tasksFor(tx, { type: "contact", id: orgs.J.contact }))[0]).toMatchObject({ id: t, status: "done" });
      await trashTask(tx, ctx("J"), t);
      expect(await tasksFor(tx, { type: "contact", id: orgs.J.contact })).toHaveLength(0);
    });
  });

  it("groups due dates into overdue, today, this week and later", () => {
    expect(bucket("2026-11-01", "2026-11-02")).toBe("overdue");
    expect(bucket("2026-11-02", "2026-11-02")).toBe("today");
    expect(bucket("2026-11-09", "2026-11-02")).toBe("week");
    expect(bucket("2026-11-10", "2026-11-02")).toBe("later");
    expect(bucket(null, "2026-11-02")).toBe("later");
  });
});
