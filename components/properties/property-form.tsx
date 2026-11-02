"use client";

import Link from "next/link";
import { useActionState, useMemo } from "react";
import {
  FormMessage,
  SubmitButton,
  type FormState,
} from "@/components/app/form-bits";
import {
  AddressFields,
  SelectField,
  TextField,
} from "@/components/crm/form-parts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/native";
import type { Address } from "@/lib/db/schema";

export type PropertyFormValues = {
  contactId: string | null;
  name: string | null;
  type: string;
  neighborhood: string | null;
  yearBuilt: string | null;
  accessNotes: string | null;
  notes: string | null;
  address: Address;
};

export function PropertyForm({
  action,
  values: initial,
  contacts,
  types,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: PropertyFormValues;
  contacts: { id: string; name: string }[];
  types: { value: string; label: string }[];
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const sub = state?.values as Record<string, string> | undefined;
  const values: PropertyFormValues = sub
    ? {
        ...initial,
        ...Object.fromEntries(
          Object.keys(initial)
            .filter((k) => k in sub)
            .map((k) => [k, sub[k]]),
        ),
        address: Object.fromEntries(
          ["line1", "line2", "city", "state", "zip"].map((k) => [
            k,
            sub[`address.${k}`] ?? "",
          ]),
        ),
      }
    : initial;
  const version = useMemo(() => Math.random().toString(36), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form key={version} action={formAction} className="grid gap-6">
      <FormMessage state={state} />
      <Card>
        <CardContent className="pt-6">
          <AddressFields value={values.address} state={state} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>About the property</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="contactId"
            title="Owner or client"
            state={state}
            defaultValue={values.contactId}
            empty="Pick a client"
            options={contacts.map((c) => ({ value: c.id, label: c.name }))}
          />
          <TextField
            name="name"
            title="Nickname (optional)"
            state={state}
            defaultValue={values.name}
            placeholder="Fourplex on 4th, Lake house"
            autoComplete="off"
          />
          <SelectField
            name="type"
            title="Type"
            state={state}
            defaultValue={values.type}
            options={types}
          />
          <TextField
            name="neighborhood"
            title="Neighborhood or subdivision"
            state={state}
            defaultValue={values.neighborhood}
            placeholder="Westwood"
            autoComplete="off"
          />
          <TextField
            name="yearBuilt"
            title="Year built"
            state={state}
            defaultValue={values.yearBuilt}
            inputMode="numeric"
            placeholder="1998"
            autoComplete="off"
          />
          <TextField
            name="accessNotes"
            title="Access"
            state={state}
            defaultValue={values.accessNotes}
            placeholder="Gate code, lockbox, dog in back yard"
            autoComplete="off"
          />
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              name="notes"
              rows={3}
              defaultValue={values.notes ?? ""}
              placeholder="Roof age, HOA rules, tenant names…"
            />
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-3">
        <SubmitButton className="h-11 px-6">{submitLabel}</SubmitButton>
        <Link
          href={cancelHref}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
