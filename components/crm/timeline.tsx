import { CalendarClock, Mail, MessageSquare, NotebookPen, Phone, Pin, RefreshCw, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { timeline } from "@/lib/crm/activities";
import type { Subject } from "@/lib/crm/tags";
import { dateTime, timeAgo } from "@/lib/format";
import { DeleteNoteButton, NoteComposer, PinButton } from "./record-buttons";

const ICONS = { note: NotebookPen, call: Phone, email: Mail, sms: MessageSquare, meeting: CalendarClock, status_change: RefreshCw, system: Sparkles };
const VERB: Record<string, string> = {
  note: "added a note",
  call: "logged a call",
  email: "logged an email",
  sms: "logged a text",
  meeting: "logged a meeting",
  status_change: "changed the stage",
  system: "",
};
type Entry = Awaited<ReturnType<typeof timeline>>[number];

export function Timeline({
  subject,
  entries,
  meId,
  canWrite,
}: {
  subject: Subject;
  entries: Entry[];
  meId: string;
  canWrite: boolean;
}) {
  const pinned = entries.filter((e) => e.pinned);
  const rest = entries.filter((e) => !e.pinned);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes and activity</CardTitle>
        <CardDescription>Good notes win jobs. Pin the ones the whole team should see first.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {canWrite && <NoteComposer subject={subject} />}
        {pinned.length > 0 && (
          <section aria-label="Pinned notes" className="grid gap-4 rounded-lg border border-primary/30 bg-primary/5 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Pin className="size-4" aria-hidden /> Pinned
            </h3>
            <ol className="grid gap-5">
              {pinned.map((e) => (
                <Item key={e.id} e={e} meId={meId} canWrite={canWrite} />
              ))}
            </ol>
          </section>
        )}
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet. Calls, notes and stage changes show up here as they happen.</p>
        ) : (
          <ol className="grid gap-5">
            {rest.map((e) => (
              <Item key={e.id} e={e} meId={meId} canWrite={canWrite} />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function Item({ e, meId, canWrite }: { e: Entry; meId: string; canWrite: boolean }) {
  const Icon = ICONS[e.type];
  const isNote = e.type !== "status_change" && e.type !== "system";
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{e.actorName ?? "System"}</span> <span className="text-muted-foreground">{VERB[e.type]}</span>{" "}
          <time dateTime={new Date(e.occurredAt).toISOString()} title={dateTime(e.occurredAt)} className="text-muted-foreground">
            · {timeAgo(e.occurredAt)}
          </time>
        </p>
        {e.body && (
          <p className={e.type === "status_change" ? "mt-1 text-sm font-medium" : "mt-1 text-sm whitespace-pre-wrap break-words"}>{e.body}</p>
        )}
        {canWrite && isNote && (
          <div className="mt-1 -ml-2 flex flex-wrap">
            <PinButton id={e.id} pinned={e.pinned} />
            {e.actorId === meId && <DeleteNoteButton id={e.id} />}
          </div>
        )}
      </div>
    </li>
  );
}
