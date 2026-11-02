"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveLicenseAction } from "../actions";

export function LicenseForm() {
  const [state, action] = useActionState(saveLicenseAction, undefined);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Install or replace license</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <textarea
            name="license"
            rows={8}
            spellCheck={false}
            aria-label="License file contents"
            placeholder='{ "v": 1, "payload": { … }, "sig": "…" }'
            className="w-full rounded-lg border border-input bg-transparent p-3 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pendingText="Checking…">Verify and install</SubmitButton>
            <FormMessage state={state} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
