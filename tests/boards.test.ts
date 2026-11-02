import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, dealInput, ensureSalesBoard, forecast, getBoard, getDeal, listBoards, moveDeal, trashDeal, updateDeal } from "@/lib/boards/deals";
import { timeline } from "@/lib/crm/activities";
import { createContact, getContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { opportunities, pipelineStages } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

type K = "E" | "F";
const orgs = {} as Record<K, { org: string; owner: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });
const board = {} as Record<K, { pipeline: string; stages: Record<string, string>; contact: string }>;

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Boards " + k}, ${"boards-" + k.toLowerCase()}) returning id`;
  const email = `owner@boards-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id };
  await withTenant(db, ctx(k), async (tx) => {
    const pipeline = await ensureSalesBoard(tx, ctx(k));
    const rows = await tx.select().from(pipelineStages).where(eq(pipelineStages.pipelineId, pipeline));
    const contact = await createContact(
      tx,
      ctx(k),
      contactInput.parse({
        firstName: "Sam",
        lastName: "Roof " + k,
        email: "",
        phone: "",
        secondaryPhone: "",
        alternateContacts: [],
        companyId: "",
        ownerId: "",
        type: "lead",
        lifecycleStage: "qualified",
        source: "manual",
        address: {},
        tags: "",
      }),
      {},
    );
    board[k] = { pipeline, stages: Object.fromEntries(rows.map((r) => [r.name, r.id])), contact };
  });
}

const rawDeal = (k: K, over: Record<string, string> = {}) => ({
    title: "Roof replacement",
    contactId: board[k].contact,
    pipelineId: board[k].pipeline,
    stageId: board[k].stages["New lead"],
    ownerId: "",
    value: "$12,500",
    probability: "",
    expectedCloseDate: "",
    lostReason: "",
    ...over,
});
const deal = (k: K, over: Record<string, string> = {}) => dealInput.parse(rawDeal(k, over));

const dbError = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as { cause?: { code?: string } } | null)?.cause?.code;

beforeAll(async () => {
  await seed("E");
  await seed("F");
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

describe("Boards tenant isolation", () => {
  it("gives each organization its own default board, created once", async () => {
    await withTenant(db, ctx("E"), async (tx) => {
      expect(await ensureSalesBoard(tx, ctx("E"))).toBe(board.E.pipeline);
      expect((await listBoards(tx)).map((b) => b.id)).toEqual([board.E.pipeline]);
      expect(await getBoard(tx, board.F.pipeline)).toBeNull();
    });
  });

  it("cannot read, move, edit or trash another organization's deals", async () => {
    const id = await withTenant(db, ctx("E"), (tx) => createDeal(tx, ctx("E"), deal("E")));
    expect(id).toBeTruthy();
    await withTenant(db, ctx("F"), async (tx) => {
      expect(await getDeal(tx, id!)).toBeNull();
      expect((await moveDeal(tx, ctx("F"), id!, board.F.stages["Won"])).ok).toBe(false);
      expect(await updateDeal(tx, ctx("F"), id!, deal("F", { title: "Hijack" }))).toBe(false);
      expect(await trashDeal(tx, ctx("F"), id!)).toBe(false);
      expect(await tx.select().from(opportunities)).toHaveLength(0);
    });
    const [row] = await adminSql`select title, deleted_at from opportunities where id = ${id!}`;
    expect(row).toMatchObject({ title: "Roof replacement", deleted_at: null });
  });

  it("refuses deals that point at another organization's contact, board or stage", async () => {
    await withTenant(db, ctx("E"), async (tx) => {
      expect(await createDeal(tx, ctx("E"), deal("E", { contactId: board.F.contact }))).toBeNull();
      expect(await createDeal(tx, ctx("E"), deal("E", { stageId: board.F.stages["New lead"] }))).toBeNull();
    });
    const raw = (over: Record<string, string>) =>
      withTenant(db, ctx("E"), (tx) =>
        tx.insert(opportunities).values({
          organizationId: orgs.E.org,
          title: "x",
          contactId: board.E.contact,
          pipelineId: board.E.pipeline,
          stageId: board.E.stages["New lead"],
          ...over,
        }),
      );
    expect(await dbError(raw({ contactId: board.F.contact }))).toBe("23503");
    expect(await dbError(raw({ stageId: board.F.stages["New lead"] }))).toBe("23503");
    expect(await dbError(raw({ organizationId: orgs.F.org }))).toBe("42501");
  });
});

describe("Moving deals", () => {
  it("logs moves on both timelines, follows the stage win chance, and wins the contact", async () => {
    await withTenant(db, ctx("E"), async (tx) => {
      const id = (await createDeal(tx, ctx("E"), deal("E", { title: "Deck", stageId: board.E.stages["Estimate sent"] })))!;
      expect((await getDeal(tx, id))?.probability).toBe("60.00");
      expect((await moveDeal(tx, ctx("E"), id, board.E.stages["Won"])).ok).toBe(true);
      const d = await getDeal(tx, id);
      expect(d).toMatchObject({ status: "won", probability: "100.00", stageName: "Won" });
      expect(d?.closedAt).not.toBeNull();
      expect((await timeline(tx, { type: "opportunity", id }))[0]).toMatchObject({ type: "status_change", body: "Estimate sent → Won" });
      const c = await getContact(tx, board.E.contact);
      expect(c).toMatchObject({ lifecycleStage: "won", type: "customer" });
      expect((await timeline(tx, { type: "contact", id: board.E.contact })).map((e) => e.body)).toContain("Qualified → Won");
      await moveDeal(tx, ctx("E"), id, board.E.stages["Lost"], { lostReason: "Went with a cheaper bid" });
      expect(await getDeal(tx, id)).toMatchObject({ status: "lost", lostReason: "Went with a cheaper bid" });
    });
  });

  it("will not move a card onto another board's stage", async () => {
    await withTenant(db, ctx("E"), async (tx) => {
      const id = (await createDeal(tx, ctx("E"), deal("E")))!;
      expect(await moveDeal(tx, ctx("E"), id, board.F.stages["Won"])).toEqual({ ok: false, error: "That stage is not on this board." });
    });
  });

  it("forecasts open value weighted by win chance", () => {
    expect(
      forecast([
        { value: "10000", probability: "60", status: "open" },
        { value: "5000", probability: "10", status: "open" },
        { value: "8000", probability: "100", status: "won" },
        { value: "3000", probability: "0", status: "lost" },
      ]),
    ).toEqual({ open: 15000, weighted: 6500, won: 8000 });
  });

  it("reads dollar amounts the way people type them", () => {
    expect(dealInput.safeParse(rawDeal("E")).success).toBe(true);
    expect(deal("E", { value: "$12,500.50" }).value).toBe("12500.50");
    expect(dealInput.safeParse(rawDeal("E", { value: "twelve" })).success).toBe(false);
  });
});
