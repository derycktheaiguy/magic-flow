import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMessage, getConversation, listConversations, messagesOf, promptFor, recordContext, startConversation } from "@/lib/ai/assistant";
import { listProviders, makeDefault, providerForTest, providerInput, removeProvider, saveProvider, test as testProvider } from "@/lib/ai/configs";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { AiError, chat, checkBaseUrl, embed, resolveProvider } from "@/lib/ai/gateway";
import { addActivity, setPinned } from "@/lib/crm/activities";
import { createContact } from "@/lib/crm/contacts";
import { contactInput } from "@/lib/crm/shared";
import * as schema from "@/lib/db/schema";
import { aiConversations, aiMessages, aiProviderConfigs } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

// A stand-in for an OpenAI-compatible provider.
const seen: { auth?: string; body?: Record<string, unknown> }[] = [];
let server: Server;
let base = "";
function fakeProvider() {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      seen.push({ auth: req.headers.authorization, body });
      const send = (status: number, json: unknown) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(json));
      };
      if (req.headers.authorization === "Bearer wrong-key") return send(401, { error: "invalid api key sk-secret-123" });
      if (body.model === "missing") return send(404, { error: "model not found" });
      if (req.url === "/v1/chat/completions") {
        const last = (body.messages as { content: string }[]).at(-1)!.content;
        return send(200, { model: body.model, usage: { total_tokens: 42 }, choices: [{ message: { content: `<think>hmm</think>Echo: ${last}` } }] });
      }
      if (req.url === "/v1/embeddings") return send(200, { data: (body.input as string[]).map((_, i) => ({ index: i, embedding: [i, 0.5, 1] })) });
      send(404, {});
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
const orgs = {} as Record<K, { org: string; owner: string; rep: string; contact: string }>;
const ctx = (k: K, who: "owner" | "rep" = "owner"): TenantContext => ({ organizationId: orgs[k].org, profileId: orgs[k][who], role: who === "owner" ? "owner" : "sales" });

async function seed(k: K) {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"AI Roofing " + k}, ${"ai-" + k.toLowerCase()}) returning id`;
  const ids: string[] = [];
  for (const who of ["owner", "rep"]) {
    const email = `${who}@ai-${k.toLowerCase()}.test`;
    const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
    await adminSql`insert into profiles (id, organization_id, email, full_name, role) values (${u.id}, ${org.id}, ${email}, ${who + " " + k}, ${who === "owner" ? "owner" : "sales"})`;
    ids.push(u.id);
  }
  orgs[k] = { org: org.id, owner: ids[0], rep: ids[1], contact: "" };
  orgs[k].contact = await withTenant(db, ctx(k), (tx) =>
    createContact(
      tx,
      ctx(k),
      contactInput.parse({ firstName: "Bob", lastName: "Hope " + k, email: "", phone: "405-555-7000", secondaryPhone: "", alternateContacts: [], companyId: "", ownerId: "", type: "lead", lifecycleStage: "estimating", source: "manual", address: {}, tags: "" }),
      {},
    ),
  );
}

const provider = (over: Record<string, string> = {}) => providerInput.parse({ label: "Fake", provider: "custom", baseUrl: base, model: "tiny", kind: "chat", apiKey: "sk-test-abcdef123456", ...over });

beforeAll(async () => {
  process.env.ENCRYPTION_MASTER_KEY ||= Buffer.alloc(32, 7).toString("base64");
  await fakeProvider();
  await seed("V");
  await seed("W");
});

afterAll(async () => {
  server.close();
  await appSql.end();
  await adminSql.end();
});

describe("Key encryption", () => {
  it("round-trips and refuses tampered secrets", () => {
    const enc = encryptSecret("sk-live-xyz");
    expect(enc).not.toContain("sk-live");
    expect(decryptSecret(enc)).toBe("sk-live-xyz");
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });

  it("only accepts http and https addresses without credentials", () => {
    expect(checkBaseUrl("http://localhost:11434/v1")).toBeNull();
    expect(checkBaseUrl("file:///etc/passwd")).toMatch(/http/);
    expect(checkBaseUrl("https://user:pass@example.com/v1")).toMatch(/key box/);
  });
});

describe("Provider settings", () => {
  it("stores the key encrypted, never lists it, and keeps one default per kind", async () => {
    const [a, b] = await withTenant(db, ctx("V"), async (tx) => {
      const a = (await saveProvider(tx, ctx("V"), provider({ label: "First" })))!;
      const b = (await saveProvider(tx, ctx("V"), provider({ label: "Second" })))!;
      const list = await listProviders(tx);
      expect(list.map((p) => [p.label, p.isDefault, p.keyHint])).toEqual([
        ["First", true, "…3456"],
        ["Second", false, "…3456"],
      ]);
      expect(JSON.stringify(list)).not.toContain("sk-test");
      return [a, b];
    });
    const [raw] = await adminSql`select api_key_enc from ai_provider_configs where id = ${a}`;
    expect(raw.api_key_enc).toMatch(/^v1\./);
    expect(raw.api_key_enc).not.toContain("sk-test");
    await withTenant(db, ctx("V"), async (tx) => {
      // Editing without a new key keeps the old one.
      await saveProvider(tx, ctx("V"), provider({ label: "First", apiKey: "" }), a);
      expect((await resolveProvider(tx, "chat")).apiKey).toBe("sk-test-abcdef123456");
      await makeDefault(tx, ctx("V"), b);
      expect((await resolveProvider(tx, "chat")).id).toBe(b);
      await removeProvider(tx, ctx("V"), b);
      expect((await resolveProvider(tx, "chat")).id).toBe(a);
    });
  });

  it("keeps providers and keys inside the organization", async () => {
    await withTenant(db, ctx("W"), async (tx) => {
      expect(await listProviders(tx)).toHaveLength(0);
      await expect(resolveProvider(tx, "chat")).rejects.toMatchObject({ code: "not_configured" });
    });
    const err = await withTenant(db, ctx("W"), (tx) =>
      tx.insert(aiProviderConfigs).values({ organizationId: orgs.V.org, label: "x", provider: "custom", baseUrl: base, model: "x" }),
    ).then(
      () => null,
      (e) => e as { cause?: { code?: string } },
    );
    expect(err?.cause?.code).toBe("42501");
  });
});

describe("Gateway", () => {
  it("sends the key, strips thinking, and returns embeddings in order", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const r = await chat(tx, { messages: [{ role: "user", content: "hello" }] });
      expect(r).toEqual({ content: "Echo: hello", tokens: 42, model: "tiny" });
      expect(seen.at(-1)?.auth).toBe("Bearer sk-test-abcdef123456");
      await saveProvider(tx, ctx("V"), provider({ label: "Embed", kind: "embedding", model: "nomic" }));
      expect(await embed(tx, ["a", "b"])).toEqual([
        [0, 0.5, 1],
        [1, 0.5, 1],
      ]);
    });
  });

  it("turns provider failures into plain messages without leaking the key", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const bad = (await saveProvider(tx, ctx("V"), provider({ label: "Bad key", apiKey: "wrong-key" })))!;
      const r = await testProvider((await providerForTest(tx, bad))!);
      expect(r).toEqual({ ok: false, message: "The provider refused the API key. Check the key in Settings › AI." });
      const missing = (await saveProvider(tx, ctx("V"), provider({ label: "Missing", model: "missing" })))!;
      expect((await testProvider((await providerForTest(tx, missing))!)).message).toMatch(/Model "missing"/);
      const down = (await saveProvider(tx, ctx("V"), provider({ label: "Down", baseUrl: "http://127.0.0.1:9/v1" })))!;
      const r2 = await testProvider((await providerForTest(tx, down))!);
      expect(r2.ok).toBe(false);
      expect(r2.message).toMatch(/Can't reach 127.0.0.1:9/);
      const good = (await saveProvider(tx, ctx("V"), provider({ label: "Good" })))!;
      expect((await testProvider((await providerForTest(tx, good))!)).ok).toBe(true);
    });
    expect(new AiError("x", "auth").code).toBe("auth");
  });
});

describe("Assistant", () => {
  it("builds the prompt from the record's pinned and recent notes", async () => {
    await withTenant(db, ctx("V"), async (tx) => {
      const { id } = await addActivity(tx, ctx("V"), { type: "contact", id: orgs.V.contact }, { type: "note", body: "Wife makes the call. Budget 12k." });
      await setPinned(tx, ctx("V"), id, true);
      const rec = (await recordContext(tx, { type: "contact", id: orgs.V.contact }))!;
      expect(rec.label).toBe("Bob Hope V");
      expect(rec.text).toContain("Pinned notes:");
      expect(rec.text).toContain("Wife makes the call. Budget 12k.");
      expect(rec.text).toMatch(/note written by (team member|the system)/);
      expect(rec.text).toContain("phone 405-555-7000");
      const conv = await startConversation(tx, ctx("V"), { type: "contact", id: orgs.V.contact }, "About Bob");
      await addMessage(tx, ctx("V"), conv, { role: "user", content: "Who decides?" });
      const prompt = (await promptFor(tx, conv))!;
      expect(prompt[0].role).toBe("system");
      expect(prompt[0].content).toContain("AI Roofing V");
      expect(prompt[0].content).toContain("Wife makes the call");
      expect(prompt.at(-1)).toEqual({ role: "user", content: "Who decides?" });
    });
    await withTenant(db, ctx("W"), async (tx) => expect(await recordContext(tx, { type: "contact", id: orgs.V.contact })).toBeNull());
  });

  it("keeps each person's chats private, even from teammates", async () => {
    const conv = await withTenant(db, ctx("V"), async (tx) => {
      const id = await startConversation(tx, ctx("V"), null, "Private");
      await addMessage(tx, ctx("V"), id, { role: "user", content: "secret plan" });
      return id;
    });
    await withTenant(db, ctx("V", "rep"), async (tx) => {
      expect(await getConversation(tx, conv)).toBeNull();
      expect(await messagesOf(tx, conv)).toHaveLength(0);
      expect(await listConversations(tx, ctx("V", "rep"))).toHaveLength(0);
    });
    const err = await withTenant(db, ctx("V", "rep"), (tx) =>
      tx.insert(aiMessages).values({ organizationId: orgs.V.org, conversationId: conv, role: "user", content: "sneak" }),
    ).then(
      () => null,
      (e) => e as { cause?: { code?: string } },
    );
    expect(err?.cause?.code).toBe("42501");
    await withTenant(db, ctx("W"), async (tx) => expect(await tx.select().from(aiConversations)).toHaveLength(0));
    const [{ n }] = await adminSql`select count(*)::int n from ai_messages where conversation_id = ${conv}`;
    expect(n).toBe(1);
  });
});
