"use client";

import { CheckCircle2, CircleAlert, Star, Trash2, Zap } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  FieldError,
  FormMessage,
  SubmitButton,
} from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native";
import { cn } from "@/lib/utils";
import {
  makeDefaultAction,
  removeProviderAction,
  saveProviderAction,
  testProviderAction,
} from "./actions";

type Preset = {
  key: string;
  label: string;
  baseUrl: string;
  needsKey: boolean;
};

export function ProviderForm({
  presets,
  id,
  initial,
  hasKey,
  onDone,
}: {
  presets: Preset[];
  id?: string;
  initial?: {
    label: string;
    provider: string;
    baseUrl: string;
    model: string;
    kind: string;
  };
  hasKey?: boolean;
  onDone?: () => void;
}) {
  const [state, action] = useActionState(
    saveProviderAction.bind(null, id ?? null),
    undefined,
  );
  const v = (state?.values as Record<string, string> | undefined) ?? initial;
  const [provider, setProvider] = useState(v?.provider ?? "ollama");
  const [baseUrl, setBaseUrl] = useState(
    v?.baseUrl ?? presets.find((p) => p.key === "ollama")!.baseUrl,
  );
  const preset = presets.find((p) => p.key === provider)!;
  // Close the edit panel once a save succeeds.
  useEffect(() => {
    if (state?.ok && onDone) onDone();
  }, [state, onDone]);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="provider">Service</Label>
        <NativeSelect
          id="provider"
          name="provider"
          value={provider}
          onChange={(e) => {
            const next = presets.find((p) => p.key === e.target.value)!;
            setProvider(next.key);
            if (next.baseUrl) setBaseUrl(next.baseUrl);
          }}
        >
          {presets.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="kind">Used for</Label>
        <NativeSelect id="kind" name="kind" defaultValue={v?.kind ?? "chat"}>
          <option value="chat">Chat and writing</option>
          <option value="embedding">Embeddings (memory and search)</option>
        </NativeSelect>
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="baseUrl">Address</Label>
        <Input
          id="baseUrl"
          name="baseUrl"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <FieldError state={state} name="baseUrl" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="model">Model name</Label>
        <Input
          id="model"
          name="model"
          defaultValue={v?.model ?? ""}
          placeholder={provider === "ollama" ? "gemma4:e2b" : "gpt-5-mini"}
          autoComplete="off"
          spellCheck={false}
        />
        <FieldError state={state} name="model" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="label">Name in Magic Flow</Label>
        <Input
          id="label"
          name="label"
          defaultValue={v?.label ?? ""}
          placeholder="Local Gemma"
          autoComplete="off"
        />
        <FieldError state={state} name="label" />
      </div>
      {preset.needsKey || hasKey ? (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="apiKey">API key</Label>
          <Input
            id="apiKey"
            name="apiKey"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            placeholder={
              hasKey
                ? "Saved. Leave blank to keep it."
                : "Paste the key from your provider's account page"
            }
          />
          <p className="text-xs text-muted-foreground">
            Stored encrypted on your server and never shown again. Only this
            install uses it.
          </p>
        </div>
      ) : (
        <input type="hidden" name="apiKey" value="" />
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="Saving…">
          {id ? "Save changes" : "Add provider"}
        </SubmitButton>
        {onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        <FormMessage state={state?.error ? state : undefined} />
        {state?.ok && (
          <p className="text-sm text-muted-foreground">{state.ok}</p>
        )}
      </div>
    </form>
  );
}

export function ProviderRow({
  p,
  presets,
}: {
  p: {
    id: string;
    label: string;
    provider: string;
    baseUrl: string;
    model: string;
    kind: string;
    isDefault: boolean;
    keyHint: string | null;
    lastTestOk: boolean | null;
    lastTestMessage: string | null;
  };
  presets: Preset[];
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(
    p.lastTestOk == null
      ? null
      : { ok: p.lastTestOk, message: p.lastTestMessage ?? "" },
  );
  return (
    <li className="grid gap-3 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-medium">
            {p.label}
            {p.isDefault && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <Star className="size-3" /> Default for{" "}
                {p.kind === "chat" ? "chat" : "embeddings"}
              </span>
            )}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {p.model} · {p.baseUrl}
            {p.keyHint && ` · key ${p.keyHint}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setResult(null);
                setResult(await testProviderAction(p.id));
              })
            }
          >
            <Zap /> {pending ? "Testing…" : "Test"}
          </Button>
          {!p.isDefault && (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => start(() => makeDefaultAction(p.id))}
            >
              Make default
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing((e) => !e)}
          >
            {editing ? "Close" : "Edit"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove ${p.label}`}
            disabled={pending}
            onClick={() => {
              if (confirm(`Remove ${p.label}? Its saved key is deleted.`))
                start(() => removeProviderAction(p.id));
            }}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {result && (
        <p
          role="status"
          className={cn(
            "flex items-start gap-2 text-sm",
            result.ok
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-destructive",
          )}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {result.message}
        </p>
      )}
      {editing && (
        <div className="rounded-lg border p-4">
          <ProviderForm
            presets={presets}
            id={p.id}
            initial={p}
            hasKey={!!p.keyHint}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </li>
  );
}
