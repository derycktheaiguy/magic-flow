"use client";

import { ArrowUp, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { askAction } from "@/app/(app)/assistant/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/native";
import type { AskSubject } from "@/lib/ai/assistant";
import { RichText } from "./rich-text";
import { cn } from "@/lib/utils";

type Msg = { id: string; role: string; content: string };

export function ChatPanel({
  conversationId,
  subject,
  initial,
  suggestions,
  onConversation,
  className,
}: {
  conversationId: string | null;
  subject: AskSubject | null;
  initial: Msg[];
  suggestions: string[];
  /** Set by the side panel, which keeps the chat in place instead of moving
   *  to the chat's own page. */
  onConversation?: (id: string) => void;
  className?: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [convId, setConvId] = useState(conversationId);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  const send = (q: string) => {
    const question = q.trim();
    if (!question || pending) return;
    setError(null);
    setText("");
    setMessages((m) => [
      ...m,
      { id: `local-${Date.now()}`, role: "user", content: question },
    ]);
    start(async () => {
      const r = await askAction({
        conversationId: convId,
        subject: convId ? null : subject,
        text: question,
      });
      if (r.conversationId && r.conversationId !== convId) {
        setConvId(r.conversationId);
        if (onConversation) onConversation(r.conversationId);
        else router.replace(`/assistant/${r.conversationId}`, { scroll: false });
      }
      if (r.error) setError(r.error);
      else if (r.reply)
        setMessages((m) => [
          ...m,
          { id: `reply-${Date.now()}`, role: "assistant", content: r.reply },
        ]);
    });
  };

  return (
    <div className={cn("flex min-h-[60dvh] flex-col rounded-xl border bg-card", className)}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="grid gap-3 py-6 text-center">
            <Sparkles className="mx-auto size-8 text-primary" aria-hidden />
            <p className="text-sm text-muted-foreground">
              {subject
                ? "Ask anything. The assistant reads this record’s notes, tasks, jobs and history."
                : "Ask anything: a text to write, a plan for the day, or a question about the trade."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-full border px-3 py-1.5 text-sm hover:bg-accent"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "flex",
              m.role === "user" ? "justify-end" : "justify-start",
            )}
          >
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm break-words",
                m.role === "user"
                  ? "rounded-br-sm bg-primary whitespace-pre-wrap text-primary-foreground"
                  : "rounded-bl-sm bg-muted",
              )}
            >
              {/* Your own words stay exactly as typed; replies get formatting. */}
              {m.role === "user" ? m.content : <RichText text={m.content} />}
            </div>
          </div>
        ))}
        {pending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm text-muted-foreground">
              Thinking…
            </div>
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          >
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
          rows={2}
          aria-label="Ask the assistant"
          placeholder={subject ? "Ask about this record, write a text, plan the next step…" : "Ask anything, write a text, plan your day…"}
          className="min-h-11 resize-none"
        />
        <Button
          type="submit"
          size="icon"
          className="size-11 shrink-0"
          disabled={pending || !text.trim()}
          aria-label="Send"
        >
          <ArrowUp />
        </Button>
      </form>
    </div>
  );
}
