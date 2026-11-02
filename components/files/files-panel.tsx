"use client";

import { Camera, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Paperclip, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { setDocTypeAction, trashDocumentAction } from "@/app/(app)/files/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native";
import { cn } from "@/lib/utils";

export type FileItem = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  docType: string;
  createdAt: string;
  uploaderName: string | null;
  // Set when the file belongs to a related record, like the client on a deal page.
  from?: string;
};

const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const viewable = (m: string) => ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(m);
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function FilesPanel({
  subject,
  files,
  docTypes,
  accept,
  canWrite,
  title = "Files and photos",
}: {
  subject: { type: string; id: string };
  files: FileItem[];
  docTypes: { value: string; label: string }[];
  accept: string;
  canWrite: boolean;
  title?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "photos" | "docs">("all");
  const [docType, setDocType] = useState("");
  const [dragging, setDragging] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const photos = files.filter((f) => viewable(f.mimeType));
  const docs = files.filter((f) => !viewable(f.mimeType));
  const label = Object.fromEntries(docTypes.map((t) => [t.value, t.label]));

  async function upload(list: FileList | File[] | null) {
    const chosen = Array.from(list ?? []);
    if (!chosen.length) return;
    setError(null);
    setBusy(`Uploading ${chosen.length} ${chosen.length === 1 ? "file" : "files"}…`);
    const body = new FormData();
    body.set("subjectType", subject.type);
    body.set("subjectId", subject.id);
    if (docType) body.set("docType", docType);
    chosen.forEach((f) => body.append("files", f));
    try {
      const r = await fetch("/api/files", { method: "POST", body });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) setError(j.error ?? "Upload failed. Try again.");
      else router.refresh();
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(null);
      if (pick.current) pick.current.value = "";
      if (camera.current) camera.current.value = "";
    }
  }

  return (
    <Card
      onDragOver={(e) => {
        if (!canWrite || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!canWrite || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        upload(e.dataTransfer.files);
      }}
      className={cn(dragging && "ring-2 ring-primary")}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Paperclip className="size-4" aria-hidden /> {title}
          <span className="text-sm font-normal text-muted-foreground">{files.length}</span>
        </CardTitle>
        <CardDescription>Photos, contracts, insurance papers and plans, kept with this record.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {canWrite && (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => pick.current?.click()} disabled={!!busy}>
                <Upload /> Add files
              </Button>
              <Button type="button" variant="outline" onClick={() => camera.current?.click()} disabled={!!busy}>
                <Camera /> Take photo
              </Button>
              <NativeSelect aria-label="File type" value={docType} onChange={(e) => setDocType(e.target.value)} className="w-auto">
                <option value="">Type: detect</option>
                {docTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    Type: {t.label}
                  </option>
                ))}
              </NativeSelect>
              <input ref={pick} type="file" multiple accept={accept} className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files)} />
              <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files)} />
            </div>
            <p className="hidden text-xs text-muted-foreground md:block">Or drop files anywhere on this card. Up to 50 MB each.</p>
            <p role="status" aria-live="polite" className={cn("text-sm", error ? "font-medium text-destructive" : "text-muted-foreground")}>
              {error ?? busy}
            </p>
          </div>
        )}

        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">No files yet.</p>
        ) : (
          <>
            {photos.length > 0 && docs.length > 0 && (
              <div role="tablist" aria-label="Show" className="flex gap-1.5">
                {(
                  [
                    ["all", `All ${files.length}`],
                    ["photos", `Photos ${photos.length}`],
                    ["docs", `Documents ${docs.length}`],
                  ] as const
                ).map(([k, t]) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={filter === k}
                    onClick={() => setFilter(k)}
                    className={cn("rounded-full border px-3 py-1 text-sm", filter === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            {filter !== "docs" && photos.length > 0 && (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((f, i) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => setViewer(i)}
                      className="group relative block aspect-square w-full overflow-hidden rounded-lg border bg-muted"
                      aria-label={`View ${f.fileName}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- private files stream from our own route */}
                      <img src={`/api/files/${f.id}`} alt="" loading="lazy" className="size-full object-cover transition group-hover:scale-105" />
                      {f.from && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] text-white">{f.from}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {filter !== "photos" && docs.length > 0 && (
              <ul className="grid divide-y rounded-lg border">
                {docs.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 p-3">
                    <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline">
                        {f.fileName}
                      </a>
                      <p className="text-xs text-muted-foreground">
                        {label[f.docType] ?? f.docType} · {size(f.sizeBytes)} · {day(f.createdAt)}
                        {f.uploaderName && ` · ${f.uploaderName}`}
                        {f.from && ` · from ${f.from}`}
                      </p>
                    </div>
                    <FileActions file={f} docTypes={docTypes} canWrite={canWrite && !f.from} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
      {viewer !== null && photos[viewer] && (
        <Viewer
          photos={photos}
          index={viewer}
          setIndex={setViewer}
          docTypes={docTypes}
          canWrite={canWrite}
          label={label}
        />
      )}
    </Card>
  );
}

function FileActions({ file, docTypes, canWrite, onDone }: { file: FileItem; docTypes: { value: string; label: string }[]; canWrite: boolean; onDone?: () => void }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-1">
      {canWrite && (
        <NativeSelect
          aria-label={`Type of ${file.fileName}`}
          value={file.docType}
          disabled={pending}
          onChange={(e) => start(() => setDocTypeAction(file.id, e.target.value))}
          className="h-9 w-auto text-sm"
        >
          {docTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </NativeSelect>
      )}
      <a href={`/api/files/${file.id}?download`} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent" aria-label={`Download ${file.fileName}`} title="Download">
        <Download className="size-4" />
      </a>
      {canWrite && (
        <Button
          variant="ghost"
          size="icon"
          disabled={pending}
          aria-label={`Delete ${file.fileName}`}
          title="Delete"
          onClick={() => {
            if (confirm(`Move ${file.fileName} to the trash?`))
              start(async () => {
                await trashDocumentAction(file.id);
                onDone?.();
              });
          }}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
}

function Viewer({
  photos,
  index,
  setIndex,
  docTypes,
  canWrite,
  label,
}: {
  photos: FileItem[];
  index: number;
  setIndex: (i: number | null) => void;
  docTypes: { value: string; label: string }[];
  canWrite: boolean;
  label: Record<string, string>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const f = photos[index];
  const prev = () => setIndex((index - 1 + photos.length) % photos.length);
  const next = () => setIndex((index + 1) % photos.length);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={() => setIndex(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") prev();
        if (e.key === "ArrowRight") next();
      }}
      aria-label={f.fileName}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/80"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 p-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{f.fileName}</p>
            <p className="text-xs text-white/70">
              {label[f.docType] ?? f.docType} · {day(f.createdAt)}
              {f.uploaderName && ` · ${f.uploaderName}`} · {index + 1} of {photos.length}
            </p>
          </div>
          <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-white/10" aria-label="Open full size" title="Open full size">
            <ExternalLink className="size-5" />
          </a>
          <div className="rounded-md bg-white text-foreground">
            <FileActions file={f} docTypes={docTypes} canWrite={canWrite && !f.from} onDone={() => setIndex(null)} />
          </div>
          <button type="button" onClick={() => ref.current?.close()} className="inline-flex size-10 items-center justify-center rounded-md hover:bg-white/10" aria-label="Close">
            <X className="size-6" />
          </button>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- private files stream from our own route */}
          <img src={`/api/files/${f.id}`} alt={f.fileName} className="max-h-full max-w-full object-contain" />
          {photos.length > 1 && (
            <>
              <button type="button" onClick={prev} className="absolute top-1/2 left-2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Previous photo">
                <ChevronLeft className="size-7" />
              </button>
              <button type="button" onClick={next} className="absolute top-1/2 right-2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Next photo">
                <ChevronRight className="size-7" />
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
