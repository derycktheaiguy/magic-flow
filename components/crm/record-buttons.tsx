"use client";

import { useActionState, useTransition } from "react";
import { Pin, PinOff } from "lucide-react";
import { addNoteAction, deleteNoteAction, setPinnedAction } from "@/app/(app)/activity-actions";
import { FieldError, FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { NativeSelect, Textarea } from "@/components/ui/native";
import type { Subject } from "@/lib/crm/tags";

const KINDS = ["note", "call", "email", "sms", "meeting"] as const;
const KIND_LABEL: Record<string, string> = { note: "Note", call: "Call", email: "Email", sms: "Text", meeting: "Meeting" };

export function NoteComposer({ subject }: { subject: Subject }) {
  const [state, action] = useActionState(addNoteAction.bind(null, subject), undefined);
  // React resets the form after each submit, so the box clears on save.
  return (
    <form action={action} className="grid gap-3">
      <Textarea
        name="body"
        rows={3}
        aria-label="Write a note"
        placeholder="What happened? Budget, timeline, who decides, objections… type @ and a name to tell a teammate."
        aria-invalid={state?.fieldErrors?.body ? true : undefined}
      />
      <FieldError state={state} name="body" />
      <div className="flex flex-wrap items-center gap-3">
        <NativeSelect name="type" aria-label="Kind" defaultValue="note" className="w-auto">
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </NativeSelect>
        <SubmitButton pendingText="Saving…">Save note</SubmitButton>
        <div className="min-w-0 flex-1">
          <FormMessage state={state?.error ? state : undefined} />
          {state?.ok && <p className="text-sm text-muted-foreground">{state.ok}</p>}
        </div>
      </div>
    </form>
  );
}

export function DeleteNoteButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this note?")) start(() => deleteNoteAction(id));
      }}
    >
      Delete
    </Button>
  );
}

export function PinButton({ id, pinned }: { id: string; pinned: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(() => setPinnedAction(id, !pinned))}>
      {pinned ? <PinOff /> : <Pin />} {pinned ? "Unpin" : "Pin"}
    </Button>
  );
}

export function TrashButton({ action, what }: { action: () => Promise<void>; what: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="destructive"
      disabled={pending}
      onClick={() => {
        if (confirm(`Move this ${what} to the trash? Its history is kept.`)) start(() => action());
      }}
    >
      {pending ? "Removing…" : "Move to trash"}
    </Button>
  );
}

