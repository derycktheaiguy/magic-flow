"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

// `values` echoes a rejected submission back, because React resets the form
// after every action and would otherwise wipe what the user typed.
export type FormState =
  | {
      error?: string;
      fieldErrors?: Record<string, string>;
      ok?: string;
      values?: Record<string, string | string[]>;
      // Existing records that look like the one being added (see findDuplicates).
      duplicates?: { id: string; name: string; reason: string }[];
    }
  | undefined;

export function SubmitButton({ children, pendingText, className }: { children: React.ReactNode; pendingText?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className={className}>
      {pending ? (pendingText ?? "Saving…") : children}
    </Button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state?.error)
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p role="status" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground">
        {state.ok}
      </p>
    );
  return null;
}

export function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state?.fieldErrors?.[name];
  return msg ? <p className="text-sm font-medium text-destructive">{msg}</p> : null;
}
