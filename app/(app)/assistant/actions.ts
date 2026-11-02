"use server";

import { revalidatePath } from "next/cache";
import {
  addMessage,
  promptFor,
  recordContext,
  startConversation,
  type AskSubject,
} from "@/lib/ai/assistant";
import { AiError, chatWith, embedWith, resolveProvider } from "@/lib/ai/gateway";
import { tenantQuery } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";

const SUBJECTS = ["contact", "company", "opportunity", "job", "property"];

// Saves the question, asks the model outside any database transaction, then
// saves the answer. Returns the conversation id so a new chat gets its own URL.
export async function askAction(input: {
  conversationId: string | null;
  subject: AskSubject | null;
  text: string;
}) {
  const text = input.text.trim().slice(0, 4000);
  if (!text) return { error: "Type a question first." };
  if (input.conversationId && !isUuid(input.conversationId))
    return { error: "Unknown chat." };
  if (
    input.subject &&
    (!SUBJECTS.includes(input.subject.type) || !isUuid(input.subject.id))
  )
    return { error: "Unknown record." };

  // The question's embedding finds related memories. Optional: without an
  // embedding model, or if it fails, the assistant still has the record's own.
  let recall: { model: string; vector: number[] } | null = null;
  try {
    const p = await tenantQuery((tx) => resolveProvider(tx, "embedding"));
    recall = { model: p.model, vector: (await embedWith(p, [text]))[0] };
  } catch {
    recall = null;
  }

  let prepared: {
    conversationId: string;
    messages: NonNullable<Awaited<ReturnType<typeof promptFor>>>;
    provider: Awaited<ReturnType<typeof resolveProvider>>;
  };
  try {
    prepared = await tenantQuery(async (tx, s) => {
      const provider = await resolveProvider(tx, "chat");
      let conversationId = input.conversationId;
      if (!conversationId) {
        const record = input.subject
          ? await recordContext(tx, input.subject)
          : null;
        if (input.subject && !record)
          throw new AiError("That record was removed.", "not_found");
        conversationId = await startConversation(
          tx,
          s,
          record ? input.subject : null,
          record ? `About ${record.label}` : text.slice(0, 60),
        );
      }
      await addMessage(tx, s, conversationId, { role: "user", content: text });
      const messages = await promptFor(tx, conversationId, recall);
      if (!messages) throw new AiError("This chat was removed.", "not_found");
      return { conversationId, messages, provider };
    });
  } catch (e) {
    if (e instanceof AiError) return { error: e.message };
    throw e;
  }

  try {
    const reply = await chatWith(prepared.provider, {
      messages: prepared.messages,
      maxTokens: 1500,
    });
    await tenantQuery((tx, s) =>
      addMessage(tx, s, prepared.conversationId, {
        role: "assistant",
        content: reply.content,
        tokens: reply.tokens,
        model: reply.model,
      }),
    );
    revalidatePath("/assistant");
    return { conversationId: prepared.conversationId, reply: reply.content };
  } catch (e) {
    return {
      conversationId: prepared.conversationId,
      error:
        e instanceof AiError
          ? e.message
          : "The assistant hit an error. Try again.",
    };
  }
}
