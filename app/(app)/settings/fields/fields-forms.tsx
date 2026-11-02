"use client";

import { useActionState, useTransition } from "react";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { installManifestAction, removeCustomFieldAction } from "../actions";

const EXAMPLE = JSON.stringify(
  {
    id: "company-credentials",
    name: "Company credentials",
    version: "1.0.0",
    tier: 1,
    custom_fields: [
      { entity: "organization", key: "contractor_license", label: "Contractor license #", type: "text" },
      { entity: "organization", key: "insurance_expires", label: "Insurance expires", type: "date" },
      { entity: "organization", key: "service_area", label: "Service area", type: "picklist", options: ["Metro", "Statewide", "Regional"] },
    ],
  },
  null,
  2,
);

export function ManifestForm() {
  const [state, action] = useActionState(installManifestAction, undefined);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Install an extension manifest</CardTitle>
        <CardDescription>
          The format the in-app agent will write for you in Phase 2. Today it installs custom fields; re-installing updates them.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <textarea
            name="manifest"
            defaultValue={EXAMPLE}
            rows={14}
            spellCheck={false}
            aria-label="Manifest JSON"
            className="w-full rounded-lg border border-input bg-transparent p-3 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pendingText="Installing…">Validate and install</SubmitButton>
          </div>
          <div className="whitespace-pre-line">
            <FormMessage state={state} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function RemoveFieldButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (confirm(`Remove “${label}”? Values already saved stay on the records but are hidden.`))
          start(() => removeCustomFieldAction(id));
      }}
    >
      Remove
    </Button>
  );
}
