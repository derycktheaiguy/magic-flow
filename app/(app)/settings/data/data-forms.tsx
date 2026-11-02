"use client";

import { Undo2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { runImportAction, undoImportAction } from "./actions";

export function UploadForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.set("file", file);
    try {
      const r = await fetch("/api/imports", { method: "POST", body });
      const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (r.ok && j.id) router.push(`/settings/data/import/${j.id}`);
      else setError(j.error ?? "Upload failed. Try again.");
    } catch {
      setError("Upload failed. Check your connection.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="grid gap-2">
      <div>
        <Button onClick={() => input.current?.click()} disabled={busy} size="lg">
          <Upload /> {busy ? "Reading the file…" : "Upload a contacts CSV"}
        </Button>
        <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} onChange={(e) => send(e.target.files?.[0])} />
      </div>
      <p role="status" aria-live="polite" className={error ? "text-sm font-medium text-destructive" : "sr-only"}>
        {error}
      </p>
    </div>
  );
}

export function RunButton({ id, count }: { id: string; count: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        size="lg"
        disabled={pending || count === 0}
        onClick={() =>
          start(async () => {
            const r = await runImportAction(id);
            if (r?.error) setError(r.error);
          })
        }
      >
        {pending ? "Importing…" : `Import ${count.toLocaleString()} ${count === 1 ? "row" : "rows"}`}
      </Button>
      {error && <p className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function UndoButton({ id, created }: { id: string; created: number }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (confirm(`Undo this import? ${created} new contacts go to the trash and updated contacts get their old details back.`)) start(() => undoImportAction(id));
      }}
    >
      <Undo2 /> {pending ? "Undoing…" : "Undo import"}
    </Button>
  );
}
