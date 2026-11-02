import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMessage, promptFor, startConversation } from "@/lib/ai/assistant";
import { providerInput, saveProvider } from "@/lib/ai/configs";
import {
  editMemory,
  forgetNote,
  listMemories,
  memoriesFor,
  parseFacts,
  queueCounts,
  queueNote,
  queueOlderNotes,
  runNoteExtractions,
  searchMemories,
  setMemoryStatus,
} from "@/lib/ai/memory";
import { addActivity } from "@/lib/crm/activities";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { aiMemories, embeddings, noteExtractions } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 3 });
const db = drizzle(appSql, { schema });

// A stand-in model: pulls "facts" out of the note by keyword, and gives each
// topic its own direction in a 3-number embedding space.
let server: Server;
let base = "";
const topic = (s: string) => (/budget|\$/i.test(s) ? [1, 0, 0] : /dog|gate/i.test(s) ? [0, 1, 0] : [0, 0, 1]);
function fakeModel() {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      const send = (json: unknown) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(json));
      };
      if (req.url === "/v1/embeddings") return send({ data: (body.input as string[]).map((t, i) => ({ index: i, embedding: topic(t) })) });
      const note = (body.messages as { content: string }[]).at(-1)!.content;
      if (note.includes("FAIL")) {
        res.writeHead(500);
        return res.end("boom");
      }
      const facts = [];
      if (/12k|12,000/.test(note)) facts.push({ kind: "fact", text: "Budget is about $12,000." });
      if (/wife/i.test(note)) facts.push({ kind: "fact", text: "His wife makes the final decision." });
      if (/dog/i.test(note)) facts.push({ kind: "preference", text: "Has a dog; keep the gate closed." });
      send({ model: body.model, choices: [{ message: { content: "Here you go:\n```json\n" + JSON.stringify({ facts }) + "\n```" } }] });
    });
  });
  return new Promise<void>((r) =>
    server.listen(0, "127.0.0.1", () => {
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
      r();
    }),
  );
}

type K = "V" | "W";
const orgs = {} as Record<K, { org: string; owner: string; contact: string }>;
const ctx = (k: K): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k].owner, role: "owner" });
const run = <T,>(k: K, fn: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) => withTenant(db, ctx(k), fn);

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Memory Roofing " + k}, ${"mem-" + k.toLowerCase()}) returning id`;
  const email = `owner@mem-${k.toLowerCase()}.test`;
  const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
  await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${"Owner " + k}, 'owner')`;
  orgs[k] = { org: org.id, owner: u.id, contact: "" };
  orgs[k].contact = await run(k, (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({ firstName: "Ann", lastName: "Lee " + k, email: "", phone: "", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "lead", lifecycleStage: "estimating", source: "manual", address: {}, tags: "" }),
      {},
    ),
  );
  for (const kind of ["chat", "embedding"] as const)
    await run(k, (tx) => saveProvider(tx, ctx(k), providerInput.parse({ label: kind, provider: "ollama", baseUrl: base, model: "tiny-" + kind, kind })));
}

// Saves a note the way the note action does: note and queue row together.
const note = (k: K, body: string) =>
  run(k, async (tx) => {
    const n = await addActivity(tx, ctx(k), { type: "contact", id: orgs[k].contact }, { type: "note", body });
    return { id: n.id, runId: await queueNote(tx, ctx(k), n.id, body) };
  });

beforeAll(async () => {
  process.env.ENCRYPTION_MASTER_KEY ||= Buffer.alloc(32, 7).toString("base64");
  await fakeModel();
  await seed("V");
  await seed("W");
});

afterAll(async () => {
  server.close();
  await appSql.end();
  await adminSql.end();
});

describe("Reading facts out of a model's answer", () => {
  it("finds JSON inside prose and code fences, and drops junk", () => {
    expect(parseFacts('Sure! ```json\n{"facts":[{"kind":"warning","text":"Paid late last time."}]}\n```')).toEqual([{ kind: "warning", text: "Paid late last time." }]);
    expect(parseFacts('{"facts":[{"kind":"odd","text":"  Wants it  done by June. "},{"text":"x"},{"kind":"fact","text":"Wants it done by June"}]}')).toEqual([{ kind: "fact", text: "Wants it done by June." }]);
    expect(parseFacts("I could not find anything.")).toEqual([]);
    expect(parseFacts('{"facts": "nope"}')).toEqual([]);
    // Cut off at the length limit: keep the whole facts before the cut.
    expect(parseFacts('```json\n{"facts":[{"kind":"fact","text":"Husband decides on money."},{"kind":"preference","text":"Texts only, \\"no calls\\" at work."},{"kind":"fact","te')).toEqual([
      { kind: "fact", text: "Husband decides on money." },
      { kind: "preference", text: 'Texts only, "no calls" at work.' },
    ]);
  });
});

describe("Agent memory", () => {
  it("learns facts from a saved note, citing the note", async () => {
    const n = await note("V", "Met Ann at the house. Wife makes the call, budget 12k. Big dog in the yard.");
    expect(n.runId).toBeTruthy();
    expect(await note("V", "ok")).toMatchObject({ runId: null }); // too short to read
    const r = await runNoteExtractions(db, ctx("V"), { ids: [n.runId!] });
    expect(r).toEqual({ read: 1, learned: 3, failed: 0 });
    const mem = await run("V", (tx) => listMemories(tx, { scope: "contact", subjectId: orgs.V.contact }));
    expect(mem.map((m) => m.body).sort()).toEqual(["Budget is about $12,000.", "Has a dog; keep the gate closed.", "His wife makes the final decision."]);
    expect(mem.every((m) => (m.evidence as { activityIds: string[] }).activityIds[0] === n.id)).toBe(true);
    expect(mem.find((m) => m.body.startsWith("Has a dog"))!.kind).toBe("preference");
    expect(mem[0].subjectName).toBe("Ann Lee V");
    // Each memory got a search vector from the embedding model.
    const vecs = await run("V", (tx) => tx.select().from(embeddings));
    expect(vecs).toHaveLength(3);
    expect(vecs[0]).toMatchObject({ ownerType: "ai_memory", model: "tiny-embedding", dims: 3 });
  });

  it("adds support instead of repeating a known fact, and never relearns a rejected one", async () => {
    const [budget] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.body, "Budget is about $12,000.")));
    const [wife] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.body, "His wife makes the final decision.")));
    await run("V", (tx) => setMemoryStatus(tx, ctx("V"), wife.id, "reject"));
    const n = await note("V", "Called back: still 12,000 budget, and the wife will decide.");
    expect((await runNoteExtractions(db, ctx("V"), { ids: [n.runId!] })).learned).toBe(0);
    const [after] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.id, budget.id)));
    expect(after.support).toBe(2);
    expect((after.evidence as { activityIds: string[] }).activityIds).toContain(n.id);
    const active = await run("V", (tx) => memoriesFor(tx, [{ scope: "contact", subjectId: orgs.V.contact }]));
    expect(active.map((m) => m.body)).not.toContain("His wife makes the final decision.");
  });

  it("puts the record's memories and related ones into the assistant prompt", async () => {
    const prompt = await run("V", async (tx) => {
      const conv = await startConversation(tx, ctx("V"), { type: "contact", id: orgs.V.contact }, "About Ann");
      await addMessage(tx, ctx("V"), conv, { role: "user", content: "What's the budget?" });
      return promptFor(tx, conv);
    });
    expect(prompt![0].content).toContain("--- Team memory ---");
    expect(prompt![0].content).toContain("- Budget is about $12,000.");
    expect(prompt![0].content).toContain("Has a dog; keep the gate closed. (preference)");
    expect(prompt![0].content).not.toContain("wife makes the final decision");
    const [used] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.body, "Budget is about $12,000.")));
    expect(used.useCount).toBeGreaterThan(0);
  });

  it("searches by meaning with vectors from the same model only", async () => {
    const hit = await run("V", (tx) => searchMemories(tx, "tiny-embedding", [0.9, 0.1, 0]));
    expect(hit[0].body).toBe("Budget is about $12,000.");
    expect(await run("V", (tx) => searchMemories(tx, "another-model", [1, 0, 0]))).toEqual([]);
    expect(await run("V", (tx) => searchMemories(tx, "tiny-embedding", [1, 0, 0, 0]))).toEqual([]);
  });

  it("lets a person's correction win", async () => {
    const [dog] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.body, "Has a dog; keep the gate closed.")));
    await run("V", (tx) => editMemory(tx, ctx("V"), dog.id, "Two dogs; text before arriving."));
    const [row] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.id, dog.id)));
    expect(row).toMatchObject({ body: "Two dogs; text before arriving.", source: "user", confirmedBy: orgs.V.owner });
    expect(await run("V", (tx) => tx.select().from(embeddings).where(eq(embeddings.ownerId, dog.id)))).toHaveLength(0);
  });

  it("forgets facts that rested only on a deleted note, unless confirmed", async () => {
    const n = await note("V", "Neighbor says the wife wants a dog-friendly crew and budget 12k.");
    await runNoteExtractions(db, ctx("V"), { ids: [n.runId!] });
    const solo = await note("V", "Just one more line: budget 12k firm, dog stays inside.");
    await run("V", (tx) => tx.delete(aiMemories).where(eq(aiMemories.body, "Budget is about $12,000.")));
    await runNoteExtractions(db, ctx("V"), { ids: [solo.runId!] });
    const [fresh] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.body, "Budget is about $12,000.")));
    expect((fresh.evidence as { activityIds: string[] }).activityIds).toEqual([solo.id]);
    expect(await run("V", (tx) => forgetNote(tx, solo.id))).toBe(1);
    expect(await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.id, fresh.id)))).toHaveLength(0);
  });

  it("queues older notes once, and marks a note failed when the model errors", async () => {
    await run("V", (tx) => addActivity(tx, ctx("V"), { type: "contact", id: orgs.V.contact }, { type: "note", body: "Old note from before memory: budget 12k." }));
    expect(await run("V", (tx) => queueOlderNotes(tx, ctx("V")))).toBe(1);
    expect(await run("V", (tx) => queueOlderNotes(tx, ctx("V")))).toBe(0);
    const bad = await note("V", "This one will FAIL to read.");
    const r = await runNoteExtractions(db, ctx("V"), { limit: 10 });
    expect(r.read).toBe(2);
    expect(r.failed).toBe(1);
    const [row] = await run("V", (tx) => tx.select().from(noteExtractions).where(eq(noteExtractions.id, bad.runId!)));
    expect(row.status).toBe("failed");
    expect(await run("V", (tx) => queueCounts(tx))).toMatchObject({ waiting: 0, failed: 1 });
  });

  it("keeps notes queued when no chat model is set up", async () => {
    await adminSql`delete from ai_provider_configs where organization_id = ${orgs.W.org} and kind = 'chat'`;
    const n = await note("W", "Budget 12k and a dog, from org W.");
    expect(await runNoteExtractions(db, ctx("W"))).toEqual({ read: 0, learned: 0, failed: 0 });
    const [row] = await run("W", (tx) => tx.select().from(noteExtractions).where(eq(noteExtractions.id, n.runId!)));
    expect(row.status).toBe("pending");
  });
});

describe("Memory isolation", () => {
  it("never shows or searches another organization's memories", async () => {
    expect(await run("W", (tx) => tx.select().from(aiMemories))).toHaveLength(0);
    expect(await run("W", (tx) => tx.select().from(embeddings))).toHaveLength(0);
    expect(await run("W", (tx) => searchMemories(tx, "tiny-embedding", [1, 0, 0]))).toEqual([]);
    expect(await run("W", (tx) => memoriesFor(tx, [{ scope: "contact", subjectId: orgs.V.contact }]))).toEqual([]);
    expect((await run("W", (tx) => tx.select().from(noteExtractions))).every((r) => r.organizationId === orgs.W.org)).toBe(true);
  });

  it("cannot write, change or delete memories in another organization", async () => {
    await expect(
      run("W", (tx) => tx.insert(aiMemories).values({ organizationId: orgs.V.org, scope: "contact", subjectId: orgs.V.contact, body: "planted" })),
    ).rejects.toThrow();
    await expect(
      run("W", (tx) => tx.insert(embeddings).values({ organizationId: orgs.V.org, ownerType: "ai_memory", ownerId: orgs.V.contact, chunk: "x", embedding: [1, 0, 0], model: "m", dims: 3 })),
    ).rejects.toThrow();
    const [victim] = await run("V", (tx) => tx.select().from(aiMemories).limit(1));
    expect(await run("W", (tx) => setMemoryStatus(tx, ctx("W"), victim.id, "reject"))).toBeNull();
    expect(await run("W", (tx) => tx.delete(aiMemories).where(eq(aiMemories.id, victim.id)).returning())).toHaveLength(0);
    const [still] = await run("V", (tx) => tx.select().from(aiMemories).where(eq(aiMemories.id, victim.id)));
    expect(still.status).toBe(victim.status);
  });
});
