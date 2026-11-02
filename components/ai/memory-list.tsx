"use client";

import { Check, Pencil, RotateCcw, ThumbsDown, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  deleteMemoryAction,
  editMemoryAction,
  memoryAction,
  restoreMemoryAction,
} from "@/app/(app)/memory-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type MemoryItem = {
  id: string;
  kind: string;
  body: string;
  scope: string;
  source: string;
  confirmed: boolean;
  status?: string;
  subjectId?: string | null;
  subjectName?: string | null;
  support?: number;
  createdAt?: Date | string;
};

const PAGES: Record<string, string> = { contact: "contacts", company: "companies", job: "jobs" };
const KIND: Record<string, string> = { preference: "Preference", warning: "Warning" };

export function MemoryList({
  items,
  admin = false,
  showSubject = false,
  readOnly = false,
}: {
  items: MemoryItem[];
  admin?: boolean;
  showSubject?: boolean;
  readOnly?: boolean;
}) {
  return (
    <ul className="divide-y">
      {items.map((m) => (
        <MemoryRow key={m.id} m={m} admin={admin} showSubject={showSubject} readOnly={readOnly} />
      ))}
    </ul>
  );
}

function MemoryRow({ m, admin, showSubject, readOnly }: { m: MemoryItem; admin: boolean; showSubject: boolean; readOnly: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.body);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rejected = m.status === "rejected";
  const run = (fn: () => Promise<unknown>) => start(async () => void (await fn()));

  return (
    <li className="grid gap-2 py-3">
      {editing ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await editMemoryAction(m.id, text);
              if (r?.error) setError(r.error);
              else setEditing(false);
            });
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} aria-label="What the AI should remember" autoFocus maxLength={240} />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>Save</Button>
            <Button type="button" variant="outline" onClick={() => { setEditing(false); setText(m.body); setError(null); }}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <p className={rejected ? "text-muted-foreground line-through" : undefined}>{m.body}</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
        {KIND[m.kind] && <Badge variant={m.kind === "warning" ? "destructive" : "secondary"}>{KIND[m.kind]}</Badge>}
        {showSubject && m.subjectId && PAGES[m.scope] && (
          <Link href={`/${PAGES[m.scope]}/${m.subjectId}`} className="font-medium text-primary hover:underline">
            {m.subjectName || "Open record"}
          </Link>
        )}
        <span>
          {m.source === "user" ? "Written by the team" : m.confirmed ? "From a note · confirmed" : "From a note"}
          {m.support && m.support > 1 ? ` · in ${m.support} notes` : ""}
        </span>
        {!editing && !readOnly && (
          <span className="ml-auto flex gap-1">
            {rejected ? (
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => restoreMemoryAction(m.id))}>
                <RotateCcw className="size-4" /> Restore
              </Button>
            ) : (
              <>
                {!m.confirmed && m.source !== "user" && (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => memoryAction(m.id, "confirm"))}>
                    <Check className="size-4" /> Right
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
                  <Pencil className="size-4" /> Fix
                </Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => memoryAction(m.id, "reject"))}>
                  <ThumbsDown className="size-4" /> Wrong
                </Button>
              </>
            )}
            {admin && (
              <Button size="sm" variant="ghost" aria-label="Delete" disabled={pending} onClick={() => run(() => deleteMemoryAction(m.id))}>
                <Trash2 className="size-4" />
              </Button>
            )}
          </span>
        )}
      </div>
    </li>
  );
}
