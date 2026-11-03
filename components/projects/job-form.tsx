"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  FieldError,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, Textarea } from "@/components/ui/native";
import type { Address } from "@/lib/db/schema";
import {
  ADJUSTER_ROLES,
  INSURANCE_LABELS,
  PAYMENT_METHODS,
  SETTLEMENT_BASES,
  type AdjusterRole,
  type AdjusterRow,
} from "@/lib/projects/insurance";

type AdjusterValue = Pick<AdjusterRow, "id" | "name" | "phone" | "phoneExt" | "email">;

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
  neighborhood: string | null;
  paymentMethod: string | null;
  carrierName: string | null;
  claimNumber: string | null;
  policyNumber: string | null;
  dateOfLoss: string | null;
  deductible: string | null;
  settlementBasis: string | null;
  adjusters: Record<AdjusterRole, AdjusterValue | null>;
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
  neighborhoods,
  carriers,
  adjusters,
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
  neighborhoods: string[];
  carriers: { id: string; name: string }[];
  adjusters: AdjusterRow[];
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
        adjusters: Object.fromEntries(
          ADJUSTER_ROLES.map((r) => [
            r,
            {
              id: sub[`adj.${r}.id`] ?? "",
              name: sub[`adj.${r}.name`] ?? "",
              phone: sub[`adj.${r}.phone`] ?? "",
              phoneExt: sub[`adj.${r}.phoneExt`] ?? "",
              email: sub[`adj.${r}.email`] ?? "",
            },
          ]),
        ) as JobFormValues["adjusters"],
      }
    : initial;
  const [payment, setPayment] = useState(values.paymentMethod ?? "");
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
          <div className="grid gap-2">
            <Label htmlFor="paymentMethod">How it&apos;s paid</Label>
            <NativeSelect
              id="paymentMethod"
              name="paymentMethod"
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
            >
              <option value="">Not set</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {INSURANCE_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </div>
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
      {/* Kept in the form (hidden) when not insurance, so switching the
          payment method back and forth never loses what was typed. */}
      <Card className={payment === "insurance" ? undefined : "hidden"}>
        <CardHeader>
          <CardTitle>Insurance claim</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="carrierName"
            title="Insurance company"
            state={state}
            defaultValue={values.carrierName}
            list="carrier-options"
            autoComplete="off"
            placeholder="State Farm"
          />
          <datalist id="carrier-options">
            {carriers.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <TextField
            name="claimNumber"
            title="Claim number"
            state={state}
            defaultValue={values.claimNumber}
            autoComplete="off"
          />
          <TextField
            name="policyNumber"
            title="Policy number"
            state={state}
            defaultValue={values.policyNumber}
            autoComplete="off"
          />
          <TextField
            name="dateOfLoss"
            title="Date of loss"
            type="date"
            state={state}
            defaultValue={values.dateOfLoss}
          />
          <TextField
            name="deductible"
            title="Deductible ($)"
            state={state}
            defaultValue={values.deductible}
            inputMode="decimal"
            autoComplete="off"
          />
          <SelectField
            name="settlementBasis"
            title="ACV or RCV"
            state={state}
            defaultValue={values.settlementBasis}
            empty="Not set"
            options={SETTLEMENT_BASES.map((b) => ({ value: b, label: INSURANCE_LABELS[b] }))}
          />
          {ADJUSTER_ROLES.map((role) => (
            <AdjusterSlot
              key={role}
              role={role}
              value={values.adjusters[role]}
              saved={adjusters}
              state={state}
            />
          ))}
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
          <TextField
            name="neighborhood"
            title="Neighborhood"
            state={state}
            defaultValue={values.neighborhood}
            list="neighborhood-options"
            autoComplete="off"
            placeholder="Pick one already used, or type a new one"
          />
          <datalist id="neighborhood-options">
            {neighborhoods.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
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

// One adjuster on the claim. Pick a saved adjuster to fill their details, or
// type a new one. Edits to a picked adjuster update them on every job.
function AdjusterSlot({
  role,
  value,
  saved,
  state,
}: {
  role: AdjusterRole;
  value: AdjusterValue | null;
  saved: AdjusterRow[];
  state: FormState;
}) {
  const blank = { id: "", name: "", phone: "", phoneExt: "", email: "" };
  const [a, setA] = useState({
    ...blank,
    ...Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [k, v ?? ""])),
  });
  const n = (f: string) => `adj.${role}.${f}`;
  const field = (f: "name" | "phone" | "phoneExt" | "email", title: string, extra: React.ComponentProps<"input"> = {}) => (
    <div className="grid gap-2">
      <Label htmlFor={n(f)}>{title}</Label>
      <Input
        id={n(f)}
        name={n(f)}
        value={a[f]}
        onChange={(e) => setA({ ...a, [f]: e.target.value })}
        autoComplete="off"
        aria-invalid={state?.fieldErrors?.[n(f)] ? true : undefined}
        {...extra}
      />
      <FieldError state={state} name={n(f)} />
    </div>
  );
  return (
    <fieldset className="grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">{INSURANCE_LABELS[role]}</legend>
      <input type="hidden" name={n("id")} value={a.id} />
      {saved.length > 0 && (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={n("pick")}>Saved adjusters</Label>
          <NativeSelect
            id={n("pick")}
            value={a.id}
            onChange={(e) => {
              const hit = saved.find((s) => s.id === e.target.value);
              setA(
                hit
                  ? { id: hit.id, name: hit.name, phone: hit.phone ?? "", phoneExt: hit.phoneExt ?? "", email: hit.email ?? "" }
                  : blank,
              );
            }}
          >
            <option value="">New adjuster (type below)</option>
            {saved.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.carrierName ? ` · ${s.carrierName}` : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {field("name", "Name")}
      {field("email", "Email", { type: "email" })}
      {field("phone", "Phone", { type: "tel" })}
      {field("phoneExt", "Ext.", { inputMode: "numeric" })}
    </fieldset>
  );
}
