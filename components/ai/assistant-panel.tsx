"use client";

import { Maximize2, Sparkles, SquarePen, X } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AskSubject } from "@/lib/ai/assistant";
import { ASSISTANT_COOKIE } from "@/lib/ai/panel-cookie";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./chat-panel";

// The assistant as a side panel that lives in the app layout, so it and its
// conversation survive moving between pages. Docked beside the page from
// 1280px, laid over the page below that (the sales board and calendar need the
// width), and a full-screen sheet on phones.

const PHONE = "(max-width: 767px)";
const DOCKED = "(min-width: 1280px)";

type PageRecord = { subject: AskSubject; label: string };
type Chat = {
  key: number;
  subject: AskSubject | null;
  label: string | null;
  conversationId: string | null;
};

type Ctx = {
  open: boolean;
  /** Restored from the cookie: shown on desktop, held back on phones until asked. */
  restored: boolean;
  toggle: () => void;
  close: () => void;
  askAbout: (r: PageRecord) => void;
  setPageRecord: (r: PageRecord | null, id?: string) => void;
};

const AssistantCtx = createContext<Ctx | null>(null);

export function useAssistant() {
  const ctx = useContext(AssistantCtx);
  if (!ctx) throw new Error("useAssistant needs AssistantProvider");
  return ctx;
}

const matches = (q: string) =>
  typeof window !== "undefined" && window.matchMedia(q).matches;

export function AssistantProvider({
  userKey,
  initialOpen,
  suggestions,
  children,
}: {
  /** The signed-in profile id, so the remembered state is per user. */
  userKey: string;
  initialOpen: boolean;
  suggestions: Record<string, string[]>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [restored, setRestored] = useState(initialOpen);
  const [page, setPage] = useState<PageRecord | null>(null);
  const [chat, setChat] = useState<Chat>({
    key: 0,
    subject: null,
    label: null,
    conversationId: null,
  });
  // The record the user said to keep the current chat over.
  const [kept, setKept] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);

  // Phones get the sheet only when asked, so they never remember it as open.
  const show = useCallback(
    (next: boolean) => {
      setOpen(next);
      setRestored(false);
      if (matches(PHONE)) return;
      document.cookie = `${ASSISTANT_COOKIE}=${next ? userKey : ""}; path=/; max-age=31536000; samesite=lax`;
    },
    [userKey],
  );

  const toggle = useCallback(() => {
    if (open && restored && matches(PHONE)) return show(true);
    show(!open);
  }, [open, restored, show]);
  const close = useCallback(() => show(false), [show]);

  const startChat = (r: PageRecord | null) =>
    setChat((c) => ({
      key: c.key + 1,
      subject: r?.subject ?? null,
      label: r?.label ?? null,
      conversationId: null,
    }));

  const askAbout = (r: PageRecord) => {
    show(true);
    if (chat.subject?.id !== r.subject.id) startChat(r);
  };

  // A record page announces itself; leaving it clears only its own entry.
  const setPageRecord = useCallback((r: PageRecord | null, id?: string) => {
    setPage((cur) => (r ? r : cur?.subject.id === id ? null : cur));
  }, []);

  // Ctrl+J (Cmd+J on a Mac) opens and closes the panel from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  // Put the cursor in the question box when the panel is opened on purpose.
  useEffect(() => {
    if (open && !restored)
      panel.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  }, [open, restored, chat.key]);

  const started = chat.conversationId !== null;
  const offer =
    page && page.subject.id !== chat.subject?.id && page.subject.id !== kept
      ? page
      : null;
  const fullPage = chat.conversationId
    ? `/assistant/${chat.conversationId}`
    : chat.subject
      ? `/assistant?about=${chat.subject.type}:${chat.subject.id}`
      : "/assistant";

  return (
    <AssistantCtx.Provider
      value={{ open, restored, toggle, close, askAbout, setPageRecord }}
    >
      {children}
      <aside
        id="assistant-panel"
        ref={panel}
        aria-label="Assistant"
        inert={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !matches(DOCKED)) {
            e.stopPropagation();
            close();
          }
        }}
        className={cn(
          "fixed inset-0 z-50 flex flex-col bg-background duration-200 ease-out",
          "md:inset-y-0 md:right-0 md:left-auto md:z-40 md:w-96 md:border-l md:shadow-2xl xl:shadow-none",
          // Visible at once on open so the question box can take focus; hidden
          // only after the slide-out on close.
          open
            ? "visible translate-x-0 transition-[translate]"
            : "invisible translate-x-full transition-[translate,visibility]",
          open && restored && "max-md:hidden",
        )}
      >
        <header className="flex h-14 shrink-0 items-center gap-1 border-b pr-2 pl-4 md:h-16">
          <Sparkles className="size-5 shrink-0 text-primary" aria-hidden />
          <div className="ml-1 min-w-0 flex-1">
            <h2 className="text-sm leading-tight font-semibold">Assistant</h2>
            <p className="truncate text-xs text-muted-foreground">
              {chat.label ? `About ${chat.label}` : "General chat"}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={() => {
              startChat(null);
              setKept(null);
            }}
            aria-label="New chat"
            title="New chat"
          >
            <SquarePen />
          </Button>
          <Link
            href={fullPage}
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11")}
            aria-label="Open in the full assistant page"
            title="Open full page and past chats"
          >
            <Maximize2 />
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={close}
            aria-label="Close assistant"
            title="Close (Ctrl+J)"
          >
            <X />
          </Button>
        </header>

        {offer && (
          <div className="shrink-0 border-b bg-muted/50 p-3 text-sm">
            {started || chat.subject ? (
              <>
                <p>
                  {chat.label
                    ? `This chat is about ${chat.label}. Start a new one about ${offer.label}?`
                    : `Start a new chat about ${offer.label}?`}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="lg" onClick={() => startChat(offer)}>
                    Ask about {short(offer.label)}
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => setKept(offer.subject.id)}
                  >
                    Keep this chat
                  </Button>
                </div>
              </>
            ) : (
              <Button
                size="lg"
                variant="outline"
                className="w-full justify-start"
                onClick={() => startChat(offer)}
              >
                <Sparkles /> Ask about {short(offer.label)}
              </Button>
            )}
          </div>
        )}

        <ChatPanel
          key={chat.key}
          conversationId={null}
          subject={chat.subject}
          initial={[]}
          suggestions={suggestions[chat.subject?.type ?? "none"] ?? suggestions.none}
          onConversation={(id) =>
            setChat((c) => ({ ...c, conversationId: id }))
          }
          className="min-h-0 flex-1 rounded-none border-0 bg-background pb-[env(safe-area-inset-bottom)]"
        />
      </aside>
    </AssistantCtx.Provider>
  );
}

const short = (s: string) => (s.length > 32 ? `${s.slice(0, 31)}…` : s);

/** Opens or closes the panel; sits in each layout's header. */
export function AssistantToggle({ className }: { className?: string }) {
  const { open, restored, toggle } = useAssistant();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-controls="assistant-panel"
      aria-expanded={open && !restored}
      aria-keyshortcuts="Control+J Meta+J"
      aria-label={open ? "Close assistant" : "Open assistant"}
      title="Assistant (Ctrl+J)"
      className={cn("size-10 shrink-0", open && "md:bg-accent md:text-accent-foreground", className)}
    >
      <Sparkles />
    </Button>
  );
}

/** A record page's "Ask AI" button: opens the panel about that record, and
 *  tells the panel which record the page is showing. */
export function AskAiButton({
  subject,
  label,
  className,
}: {
  subject: AskSubject;
  label: string;
  className?: string;
}) {
  const { askAbout, setPageRecord } = useAssistant();
  const { type, id } = subject;
  useEffect(() => {
    setPageRecord({ subject: { type, id }, label });
    return () => setPageRecord(null, id);
  }, [type, id, label, setPageRecord]);
  return (
    <button
      type="button"
      onClick={() => askAbout({ subject: { type, id }, label })}
      aria-controls="assistant-panel"
      className={cn(buttonVariants({ variant: "outline", size: "lg" }), className)}
    >
      <Sparkles /> Ask AI
    </button>
  );
}
