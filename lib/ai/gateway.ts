import "server-only";
import { and, eq } from "drizzle-orm";
import { aiProviderConfigs } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tenant";
import { decryptSecret } from "./crypto";

// The only code that talks to an AI model. Features call chat() and embed();
// which provider answers is the organization's choice in Settings.

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};
export type ResolvedProvider = {
  id: string;
  baseUrl: string;
  apiKey: string | null;
  model: string;
};

export class AiError extends Error {
  constructor(
    message: string,
    readonly code:
      | "not_configured"
      | "unreachable"
      | "auth"
      | "not_found"
      | "rate_limited"
      | "timeout"
      | "bad_response"
      | "provider",
  ) {
    super(message);
  }
}

export async function resolveProvider(
  tx: Tx,
  kind: "chat" | "embedding",
  id?: string,
): Promise<ResolvedProvider> {
  const [row] = await tx
    .select()
    .from(aiProviderConfigs)
    .where(
      and(
        eq(aiProviderConfigs.kind, kind),
        id
          ? eq(aiProviderConfigs.id, id)
          : eq(aiProviderConfigs.isDefault, true),
      ),
    );
  if (!row)
    throw new AiError(
      kind === "chat"
        ? "No AI model is set up yet. An owner can add one in Settings › AI."
        : "No embedding model is set up yet. Add one in Settings › AI.",
      "not_configured",
    );
  return {
    id: row.id,
    baseUrl: row.baseUrl.replace(/\/+$/, ""),
    apiKey: row.apiKeyEnc ? decryptSecret(row.apiKeyEnc) : null,
    model: row.model,
  };
}

// Only http(s) endpoints; anything else is refused before a request is made.
export function checkBaseUrl(url: string) {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "Enter a full address, like http://localhost:11434/v1.";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:")
    return "The address must start with http:// or https://.";
  if (u.username || u.password)
    return "Put the key in the key box, not in the address.";
  return null;
}

async function call(
  p: ResolvedProvider,
  path: string,
  body: unknown,
  timeoutMs: number,
) {
  const bad = checkBaseUrl(p.baseUrl);
  if (bad) throw new AiError(bad, "provider");
  let res: Response;
  try {
    res = await fetch(`${p.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
  } catch (e) {
    const name = (e as Error).name;
    if (name === "TimeoutError" || name === "AbortError")
      throw new AiError(
        "The AI model took too long to answer. Try again, or pick a smaller model.",
        "timeout",
      );
    throw new AiError(
      `Can't reach ${new URL(p.baseUrl).host}. Check the address and that the service is running.`,
      "unreachable",
    );
  }
  if (!res.ok) {
    // Provider error text can echo request details; keep only a short, key-free summary.
    const detail = (await res.text().catch(() => ""))
      .replace(/(sk|key|Bearer)[-_\w]*[:= ]+\S+/gi, "[hidden]")
      .slice(0, 200);
    if (res.status === 401 || res.status === 403)
      throw new AiError(
        "The provider refused the API key. Check the key in Settings › AI.",
        "auth",
      );
    if (res.status === 404)
      throw new AiError(
        `Model "${p.model}" or the address was not found. Check both in Settings › AI.`,
        "not_found",
      );
    if (res.status === 429)
      throw new AiError(
        "The provider is rate limiting or out of credit. Wait a moment or check your plan.",
        "rate_limited",
      );
    throw new AiError(
      `The provider answered with an error (${res.status})${detail ? `: ${detail}` : "."}`,
      "provider",
    );
  }
  return res.json().catch(() => {
    throw new AiError(
      "The provider sent something that isn't valid JSON.",
      "bad_response",
    );
  });
}

// Thinking models sometimes put their reasoning inline; users only see the answer.
const stripThinking = (s: string) =>
  s.replace(/<think>[\s\S]*?<\/think>/g, "").trim();

export async function chat(
  tx: Tx,
  req: {
    messages: ChatMessage[];
    providerId?: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  },
) {
  const p = await resolveProvider(tx, "chat", req.providerId);
  return chatWith(p, req);
}

export async function chatWith(
  p: ResolvedProvider,
  req: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  },
) {
  const json = (await call(
    p,
    "/chat/completions",
    {
      model: p.model,
      messages: req.messages,
      temperature: req.temperature ?? 0.3,
      max_tokens: req.maxTokens ?? 1024,
      stream: false,
    },
    req.timeoutMs ?? 120_000,
  )) as {
    choices?: { message?: { content?: string } }[];
    usage?: { total_tokens?: number };
    model?: string;
  };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== "string")
    throw new AiError("The model sent an empty answer.", "bad_response");
  return {
    content: stripThinking(content),
    tokens: json.usage?.total_tokens ?? null,
    model: json.model ?? p.model,
  };
}

export async function embed(tx: Tx, input: string[], providerId?: string) {
  const p = await resolveProvider(tx, "embedding", providerId);
  return embedWith(p, input);
}

export async function embedWith(p: ResolvedProvider, input: string[]) {
  const json = (await call(
    p,
    "/embeddings",
    { model: p.model, input },
    60_000,
  )) as { data?: { embedding?: number[]; index?: number }[] };
  const rows = json.data ?? [];
  if (
    rows.length !== input.length ||
    rows.some((r) => !Array.isArray(r.embedding))
  )
    throw new AiError(
      "The embedding model sent an unexpected answer.",
      "bad_response",
    );
  return rows
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((r) => r.embedding!);
}

// A tiny real call, so "Test connection" proves the address, key and model all work.
export async function testProvider(
  p: ResolvedProvider,
  kind: "chat" | "embedding",
) {
  const started = Date.now();
  if (kind === "embedding") {
    const [v] = await embedWith(p, ["roof replacement estimate"]);
    return `Working. ${v.length}-number vectors in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
  }
  const r = await chatWith(p, {
    messages: [{ role: "user", content: "Reply with the single word: ready" }],
    maxTokens: 300,
    timeoutMs: 90_000,
  });
  return `Working. ${r.model} answered "${r.content.slice(0, 40)}" in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
}
