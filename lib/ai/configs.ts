import "server-only";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { aiProviderConfigs } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";
import { encryptSecret, keyHint } from "./crypto";
import {
  AiError,
  checkBaseUrl,
  resolveProvider,
  testProvider,
} from "./gateway";
import { AI_PROVIDERS } from "./providers";

export const providerInput = z
  .object({
    label: z.string().trim().min(1, 'Name it, like "Local Gemma".').max(80),
    provider: z.enum(
      Object.keys(AI_PROVIDERS) as [
        keyof typeof AI_PROVIDERS,
        ...(keyof typeof AI_PROVIDERS)[],
      ],
    ),
    baseUrl: z.string().trim().min(1, "Enter the service address.").max(300),
    model: z.string().trim().min(1, "Enter the model name.").max(200),
    kind: z.enum(["chat", "embedding"]),
    // Blank on edit keeps the saved key.
    apiKey: z.string().trim().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    const bad = checkBaseUrl(v.baseUrl);
    if (bad) ctx.addIssue({ code: "custom", path: ["baseUrl"], message: bad });
  });
export type ProviderInput = z.infer<typeof providerInput>;

// What Settings may show. The key itself never leaves the server.
export const listProviders = (tx: Tx) =>
  tx
    .select({
      id: aiProviderConfigs.id,
      label: aiProviderConfigs.label,
      provider: aiProviderConfigs.provider,
      baseUrl: aiProviderConfigs.baseUrl,
      model: aiProviderConfigs.model,
      kind: aiProviderConfigs.kind,
      isDefault: aiProviderConfigs.isDefault,
      keyHint: aiProviderConfigs.keyHint,
      lastTestedAt: aiProviderConfigs.lastTestedAt,
      lastTestOk: aiProviderConfigs.lastTestOk,
      lastTestMessage: aiProviderConfigs.lastTestMessage,
    })
    .from(aiProviderConfigs)
    .orderBy(asc(aiProviderConfigs.kind), asc(aiProviderConfigs.label));

export async function saveProvider(
  tx: Tx,
  ctx: TenantContext,
  input: ProviderInput,
  id?: string,
) {
  const { apiKey, ...fields } = input;
  const key = apiKey
    ? { apiKeyEnc: encryptSecret(apiKey), keyHint: keyHint(apiKey) }
    : {};
  if (id) {
    const rows = await tx
      .update(aiProviderConfigs)
      .set({
        ...fields,
        ...key,
        lastTestOk: null,
        lastTestMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(aiProviderConfigs.id, id))
      .returning({ id: aiProviderConfigs.id });
    if (rows.length)
      await audit(
        tx,
        ctx,
        "ai_provider.update",
        { type: "ai_provider", id },
        { label: fields.label, keyChanged: !!apiKey },
      );
    return rows[0]?.id ?? null;
  }
  // The first provider of a kind becomes the default.
  const [existing] = await tx
    .select({ id: aiProviderConfigs.id })
    .from(aiProviderConfigs)
    .where(eq(aiProviderConfigs.kind, fields.kind))
    .limit(1);
  const [row] = await tx
    .insert(aiProviderConfigs)
    .values({
      ...fields,
      ...key,
      organizationId: ctx.organizationId,
      isDefault: !existing,
      createdBy: ctx.profileId,
    })
    .returning({ id: aiProviderConfigs.id });
  await audit(
    tx,
    ctx,
    "ai_provider.create",
    { type: "ai_provider", id: row.id },
    { label: fields.label, provider: fields.provider },
  );
  return row.id;
}

export async function makeDefault(tx: Tx, ctx: TenantContext, id: string) {
  const [row] = await tx
    .select({ kind: aiProviderConfigs.kind })
    .from(aiProviderConfigs)
    .where(eq(aiProviderConfigs.id, id));
  if (!row) return false;
  await tx
    .update(aiProviderConfigs)
    .set({ isDefault: false })
    .where(
      and(eq(aiProviderConfigs.kind, row.kind), ne(aiProviderConfigs.id, id)),
    );
  await tx
    .update(aiProviderConfigs)
    .set({ isDefault: true, updatedAt: new Date() })
    .where(eq(aiProviderConfigs.id, id));
  await audit(tx, ctx, "ai_provider.default", { type: "ai_provider", id });
  return true;
}

export async function removeProvider(tx: Tx, ctx: TenantContext, id: string) {
  const rows = await tx
    .delete(aiProviderConfigs)
    .where(eq(aiProviderConfigs.id, id))
    .returning({
      kind: aiProviderConfigs.kind,
      isDefault: aiProviderConfigs.isDefault,
    });
  if (!rows.length) return false;
  // Keep a default when others of the same kind remain.
  if (rows[0].isDefault) {
    const [next] = await tx
      .select({ id: aiProviderConfigs.id })
      .from(aiProviderConfigs)
      .where(eq(aiProviderConfigs.kind, rows[0].kind))
      .limit(1);
    if (next)
      await tx
        .update(aiProviderConfigs)
        .set({ isDefault: true })
        .where(eq(aiProviderConfigs.id, next.id));
  }
  await audit(tx, ctx, "ai_provider.delete", { type: "ai_provider", id });
  return true;
}

// The model call runs between two short transactions so a slow provider never
// holds a database connection: load the provider, test it, then save the result.
export async function providerForTest(tx: Tx, id: string) {
  const [row] = await tx
    .select({ kind: aiProviderConfigs.kind })
    .from(aiProviderConfigs)
    .where(eq(aiProviderConfigs.id, id));
  return row
    ? { kind: row.kind, provider: await resolveProvider(tx, row.kind, id) }
    : null;
}

export async function test(
  p: Awaited<ReturnType<typeof providerForTest>> & object,
) {
  try {
    return { ok: true, message: await testProvider(p.provider, p.kind) };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof AiError
          ? e.message
          : "The test failed for an unknown reason.",
    };
  }
}

export const recordTest = (
  tx: Tx,
  id: string,
  r: { ok: boolean; message: string },
) =>
  tx
    .update(aiProviderConfigs)
    .set({
      lastTestedAt: new Date(),
      lastTestOk: r.ok,
      lastTestMessage: r.message,
    })
    .where(eq(aiProviderConfigs.id, id));
