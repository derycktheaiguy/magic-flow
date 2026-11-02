"use client";

import { BookOpen } from "lucide-react";
import { useState, useTransition } from "react";
import { readNotesNowAction } from "@/app/(app)/memory-actions";
import { Button } from "@/components/ui/button";

export function ReadNotesButton() {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <span className="flex flex-wrap items-center gap-3 sm:ml-auto">
      {message && <span className="text-muted-foreground" role="status">{message}</span>}
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await readNotesNowAction();
            if ("error" in r) return setMessage(r.error ?? null);
            const { read, learned, failed } = r.result;
            setMessage(
              read === 0
                ? "No notes waiting. (Is a chat model set up in Settings › AI?)"
                : `Read ${read} note${read === 1 ? "" : "s"}, learned ${learned} fact${learned === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}.`,
            );
          })
        }
      >
        <BookOpen className="size-4" />
        {pending ? "Reading…" : "Read notes now"}
      </Button>
    </span>
  );
}
