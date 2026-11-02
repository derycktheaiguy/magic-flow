"use client";

import Link from "next/link";
import { useActionState, useMemo } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/app/form-bits";
import { SelectField, TextField } from "@/components/crm/form-parts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export type DealFormValues = {
  title: string;
  contactId: string | null;
  pipelineId: string;
  stageId: string;
  ownerId: string | null;
  value: string | null;
  probability: string | null;
  expectedCloseDate: string | null;
  lostReason: string | null;
};

export function DealForm({
  action,
  values: initial,
  contacts,
  stages,
  people,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: DealFormValues;
  contacts: { id: string; name: string }[];
  stages: { id: string; name: string; probabilityDefault: string }[];
  people: { id: string; fullName: string }[];
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const submitted = state?.values as Record<string, string> | undefined;
  const values = submitted ? { ...initial, ...submitted } : initial;
  // Remount after each rejected submit: selects only read defaultValue on mount.
  const version = useMemo(() => Math.random().toString(36), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form key={version} action={formAction} className="grid gap-6">
      <FormMessage state={state} />
      <input type="hidden" name="pipelineId" value={values.pipelineId} />
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <TextField
            name="title"
            title="Deal name"
            state={state}
            defaultValue={values.title}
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
            name="stageId"
            title="Stage"
            state={state}
            defaultValue={values.stageId}
            options={stages.map((s) => ({ value: s.id, label: `${s.name} (${Number(s.probabilityDefault)}%)` }))}
          />
          <TextField name="value" title="Value ($)" state={state} defaultValue={values.value} inputMode="decimal" placeholder="12500" autoComplete="off" />
          <TextField
            name="probability"
            title="Win chance (%)"
            state={state}
            defaultValue={values.probability}
            inputMode="decimal"
            placeholder="Follows the stage"
            autoComplete="off"
          />
          <TextField name="expectedCloseDate" title="Expected to close" type="date" state={state} defaultValue={values.expectedCloseDate} />
          <SelectField
            name="ownerId"
            title="Owner"
            state={state}
            defaultValue={values.ownerId}
            empty="Me"
            options={people.map((p) => ({ value: p.id, label: p.fullName }))}
          />
          <TextField name="lostReason" title="Lost reason (if lost)" state={state} defaultValue={values.lostReason} autoComplete="off" className="sm:col-span-2" />
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-3">
        <SubmitButton className="h-11 px-6">{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={buttonVariants({ variant: "outline", size: "lg" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
