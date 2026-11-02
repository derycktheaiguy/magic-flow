import Link from "next/link";
import { ChatList } from "@/components/ai/chat-list";
import { ChatPanel } from "@/components/ai/chat-panel";
import {
  listConversations,
  recordContext,
  SUGGESTIONS,
  type AskSubject,
} from "@/lib/ai/assistant";
import { aiProviderConfigs } from "@/lib/db/schema";
import { tenantQuery } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";
import { eq } from "drizzle-orm";

export const metadata = { title: "Assistant" };
const TYPES = ["contact", "company", "opportunity", "job", "property"];

// A new chat, optionally about one record (?about=contact:<id>).
export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ about?: string }>;
}) {
  const [type, id] = ((await searchParams).about ?? "").split(":");
  const wanted =
    TYPES.includes(type) && isUuid(id ?? "")
      ? ({ type, id } as AskSubject)
      : null;
  const data = await tenantQuery(async (tx, s) => ({
    chats: await listConversations(tx, s),
    record: wanted ? await recordContext(tx, wanted) : null,
    ready:
      (
        await tx
          .select({ id: aiProviderConfigs.id })
          .from(aiProviderConfigs)
          .where(eq(aiProviderConfigs.kind, "chat"))
          .limit(1)
      ).length > 0,
    canSetUp: s.role === "owner" || s.role === "admin",
  }));
  const subject = wanted && data.record ? wanted : null;
  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {data.record ? `Ask about ${data.record.label}` : "Assistant"}
        </h1>
        <p className="text-muted-foreground">
          Runs on your own AI model. Chats are private to you.
        </p>
      </div>
      {!data.ready && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          No AI model is connected yet.{" "}
          {data.canSetUp ? (
            <Link
              href="/settings/ai"
              className="font-medium text-primary hover:underline"
            >
              Connect one in Settings › AI
            </Link>
          ) : (
            "Ask an owner or admin to connect one in Settings › AI."
          )}
        </p>
      )}
      <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <ChatList items={data.chats} />
        </div>
        <ChatPanel
          conversationId={null}
          subject={subject}
          initial={[]}
          suggestions={SUGGESTIONS[subject?.type ?? "none"]}
        />
      </div>
    </div>
  );
}
