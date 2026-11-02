import Link from "next/link";
import { notFound } from "next/navigation";
import { ChatList } from "@/components/ai/chat-list";
import { ChatPanel } from "@/components/ai/chat-panel";
import {
  getConversation,
  listConversations,
  messagesOf,
  SUGGESTIONS,
} from "@/lib/ai/assistant";
import { tenantQuery } from "@/lib/auth/session";
import { isUuid } from "@/lib/crm/shared";

export const metadata = { title: "Assistant" };
const PATHS: Record<string, string> = {
  contact: "contacts",
  company: "companies",
  opportunity: "deals",
  job: "jobs",
  property: "properties",
};

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const conv = await getConversation(tx, id);
    return (
      conv && {
        conv,
        messages: await messagesOf(tx, id),
        chats: await listConversations(tx, s),
      }
    );
  });
  if (!data) notFound();
  const { conv, messages, chats } = data;
  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <div>
        <h1 className="truncate text-2xl font-semibold tracking-tight">
          {conv.title}
        </h1>
        {conv.subjectType && conv.subjectId && (
          <Link
            href={`/${PATHS[conv.subjectType]}/${conv.subjectId}`}
            className="text-sm text-primary hover:underline"
          >
            Open the record
          </Link>
        )}
      </div>
      <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <ChatList items={chats} current={id} />
        </div>
        <ChatPanel
          key={id}
          conversationId={id}
          subject={null}
          initial={messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
          }))}
          suggestions={
            SUGGESTIONS[conv.subjectType ?? "none"] ?? SUGGESTIONS.none
          }
        />
      </div>
    </div>
  );
}
