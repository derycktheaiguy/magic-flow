"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { FieldError, type FormState } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_ALTERNATES } from "@/lib/crm/shared";
import type { AlternateContact } from "@/lib/db/schema";

const BLANK: AlternateContact = { name: "" };
const FIELDS = [
  { key: "name", title: "Name", type: "text" },
  { key: "relationship", title: "Relationship", type: "text", placeholder: "Spouse, tenant, adjuster…" },
  { key: "phone", title: "Phone", type: "tel" },
  { key: "email", title: "Email", type: "email" },
] as const;

// Other people to reach about this client. Rows are posted as alt.0.name,
// alt.0.phone and so on; blank rows are ignored on save.
export function AlternatesField({ defaultValue, state }: { defaultValue: AlternateContact[]; state: FormState }) {
  const [rows, setRows] = useState(() => defaultValue.map((r, i) => ({ id: i, ...r })));
  const [next, setNext] = useState(defaultValue.length);
  const add = () => {
    setRows((r) => [...r, { id: next, ...BLANK }]);
    setNext((n) => n + 1);
  };
  return (
    <div className="grid gap-4">
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">A spouse, tenant, property manager or adjuster you can also reach about this job.</p>
      )}
      {rows.map((row, i) => (
        <fieldset key={row.id} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
          <legend className="sr-only">Other contact {i + 1}</legend>
          {FIELDS.map((f) => {
            const name = `alt.${i}.${f.key}`;
            return (
              <div key={f.key} className="grid min-w-0 gap-2">
                <Label htmlFor={`${name}-${row.id}`}>{f.title}</Label>
                <Input
                  id={`${name}-${row.id}`}
                  name={name}
                  type={f.type}
                  defaultValue={row[f.key] ?? ""}
                  placeholder={"placeholder" in f ? f.placeholder : undefined}
                  autoComplete="off"
                  aria-invalid={state?.fieldErrors?.[`alternateContacts.${i}.${f.key}`] ? true : undefined}
                />
                <FieldError state={state} name={`alternateContacts.${i}.${f.key}`} />
              </div>
            );
          })}
          <div className="sm:col-span-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows((r) => r.filter((x) => x.id !== row.id))}>
              <X /> Remove
            </Button>
          </div>
        </fieldset>
      ))}
      {rows.length < MAX_ALTERNATES && (
        <div>
          <Button type="button" variant="outline" onClick={add}>
            <Plus /> Add another contact person
          </Button>
        </div>
      )}
    </div>
  );
}
