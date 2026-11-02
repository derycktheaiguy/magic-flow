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

export type JobFormValues = {
  name: string;
  contactId: string | null;
  type: string;
  status: string;
  ownerId: string | null;
  contractValue: string | null;
  budget: string | null;
  startDate: string | null;
  targetEndDate: string | null;
  description: string | null;
  siteAddress: Address;
  propertyId: string | null;
};

const opts = (labels: Record<string, string>, keys: readonly string[]) =>
  keys.map((k) => ({ value: k, label: labels[k] ?? k }));

export function JobForm({
  action,
  values: initial,
  contacts,
  people,
  properties,
  types,
  statuses,
  labels,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: JobFormValues;
  contacts: { id: string; name: string }[];
  people: { id: string; fullName: string }[];
  properties: { id: string; label: string }[];
  types: readonly string[];
  statuses: readonly string[];
  labels: Record<string, string>;
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const sub = state?.values as Record<string, string> | undefined;
  const values: JobFormValues = sub
    ? {
        ...initial,
        ...Object.fromEntries(
          Object.keys(initial)
            .filter((k) => k in sub)
            .map((k) => [k, sub[k]]),
        ),
        siteAddress: Object.fromEntries(
          ["line1", "line2", "city", "state", "zip"].map((k) => [
            k,
            sub[`address.${k}`] ?? "",
          ]),
        ),
      }
    : initial;
  // Remount after each rejected submit: selects only read defaultValue on mount.
  const version = useMemo(() => Math.random().toString(36), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form key={version} action={formAction} className="grid gap-6">
      <FormMessage state={state} />
      <Card>
        <CardHeader>
          <CardTitle>Job</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="name"
            title="Job name"
            state={state}
            defaultValue={values.name}
            placeholder="Roof replacement, 1414 Cambridge Dr"
            autoComplete="off"
            required
            className="sm:col-span-2"
          />
          <SelectField
            name="contactId"
            title="Client"
            state={state}
            defaultValue={values.contactId}
            empty="Pick a client"
            options={contacts.map((c) => ({ value: c.id, label: c.name }))}
          />
          <SelectField
            name="type"
            title="Type"
            state={state}
            defaultValue={values.type}
            options={opts(labels, types)}
          />
          <SelectField
            name="status"
            title="Status"
            state={state}
            defaultValue={values.status}
            options={opts(labels, statuses)}
          />
          <SelectField
            name="ownerId"
            title="Project manager"
            state={state}
            defaultValue={values.ownerId}
            empty="Me"
            options={people.map((p) => ({ value: p.id, label: p.fullName }))}
          />
          <TextField
            name="contractValue"
            title="Contract value ($)"
            state={state}
            defaultValue={values.contractValue}
            inputMode="decimal"
            autoComplete="off"
          />
          <TextField
            name="budget"
            title="Budget ($)"
            state={state}
            defaultValue={values.budget}
            inputMode="decimal"
            autoComplete="off"
          />
          <TextField
            name="startDate"
            title="Start"
            type="date"
            state={state}
            defaultValue={values.startDate}
          />
          <TextField
            name="targetEndDate"
            title="Target finish"
            type="date"
            state={state}
            defaultValue={values.targetEndDate}
          />
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="description">Scope and notes</Label>
            <Textarea
              id="description"
              name="description"
              rows={4}
              defaultValue={values.description ?? ""}
              placeholder="What's included, access, materials, gate code…"
            />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Job site</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <SelectField
            name="propertyId"
            title="Property"
            state={state}
            defaultValue={values.propertyId}
            empty="The address below (adds it to the client's properties)"
            options={properties.map((p) => ({ value: p.id, label: p.label }))}
          />
          <AddressFields value={values.siteAddress} state={state} />
          <p className="text-xs text-muted-foreground">
            Pick a property, or type the address and it is saved as one. Clients
            with many properties keep every job under one name.
          </p>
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
