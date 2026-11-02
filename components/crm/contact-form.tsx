"use client";

import Link from "next/link";
import { useActionState, useMemo } from "react";
import { CustomFieldInputs } from "@/components/app/custom-field-inputs";
import { FormMessage, SubmitButton, type FormState } from "@/components/app/form-bits";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CONTACT_SOURCES, CONTACT_TYPES, EMAIL_CONSENTS, LIFECYCLE_STAGES, SMS_CONSENTS, STANDINGS } from "@/lib/crm/shared";
import type { FieldDef } from "@/lib/extensions/custom-fields";
import { fromSubmitted, type ContactFormValues } from "./form-values";
import { AlternatesField } from "./alternates-field";
import { AddressFields, SelectField, TagsField, TextField } from "./form-parts";

export function ContactForm({
  action,
  values: initial,
  companies,
  people,
  tagSuggestions,
  defs,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: ContactFormValues;
  companies: { id: string; name: string }[];
  people: { id: string; fullName: string }[];
  tagSuggestions: string[];
  defs: FieldDef[];
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const values = fromSubmitted(initial, state?.values, defs);
  // Remount after each rejected submit: selects only read defaultValue on mount.
  const version = useMemo(() => Math.random().toString(36), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form key={version} action={formAction} className="grid gap-6">
      <FormMessage state={state} />
      {state?.duplicates && (
        <div role="alert" className="grid gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-semibold">This client may already be here. Add the work to their profile instead of a second entry:</p>
          <ul className="grid gap-1">
            {state.duplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/contacts/${d.id}`} className="font-medium text-primary hover:underline">
                  Open {d.name}
                </Link>{" "}
                <span className="text-muted-foreground">({d.reason})</span>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="confirmDuplicate" value="on" className="size-4 accent-[var(--primary)]" />
            It&apos;s a different person. Add them anyway.
          </label>
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Person</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <TextField name="firstName" title="First name" state={state} defaultValue={values.firstName} autoComplete="off" required />
          <TextField name="lastName" title="Last name" state={state} defaultValue={values.lastName} autoComplete="off" />
          <TextField name="phone" title="Phone" type="tel" state={state} defaultValue={values.phone} autoComplete="off" />
          <TextField name="email" title="Email" type="email" state={state} defaultValue={values.email} autoComplete="off" />
          <TextField name="secondaryPhone" title="Other phone" type="tel" state={state} defaultValue={values.secondaryPhone} autoComplete="off" />
          <SelectField
            name="companyId"
            title="Company"
            state={state}
            defaultValue={values.companyId}
            empty="No company"
            options={companies.map((c) => ({ value: c.id, label: c.name }))}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Other contact people</CardTitle>
        </CardHeader>
        <CardContent>
          <AlternatesField defaultValue={values.alternateContacts} state={state} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Sales</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <SelectField name="lifecycleStage" title="Stage" state={state} defaultValue={values.lifecycleStage} options={LIFECYCLE_STAGES} />
          <SelectField name="type" title="Type" state={state} defaultValue={values.type} options={CONTACT_TYPES} />
          <SelectField name="source" title="Source" state={state} defaultValue={values.source} options={CONTACT_SOURCES} />
          <SelectField
            name="ownerId"
            title="Owner"
            state={state}
            defaultValue={values.ownerId}
            empty="Me"
            options={people.map((p) => ({ value: p.id, label: p.fullName }))}
          />
          <div className="sm:col-span-2">
            <TagsField defaultValue={values.tags} suggestions={tagSuggestions} state={state} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Relationship and marketing</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <SelectField name="standing" title="Would you work for them again?" state={state} defaultValue={values.standing} options={STANDINGS} />
          <TextField
            name="standingReason"
            title="Why (private to your team)"
            state={state}
            defaultValue={values.standingReason}
            placeholder="Didn't pay final invoice, hard to work with…"
            autoComplete="off"
          />
          <SelectField name="emailConsent" title="Marketing email" state={state} defaultValue={values.emailConsent} options={EMAIL_CONSENTS} />
          <SelectField name="smsConsent" title="Marketing texts" state={state} defaultValue={values.smsConsent} options={SMS_CONSENTS} />
          <p className="text-xs text-muted-foreground sm:col-span-2">
            &quot;Do not serve&quot; keeps them off every marketing list. Only mark texts as agreed when the client said yes to marketing texts.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <AddressFields value={values.address} state={state} />
        </CardContent>
      </Card>
      {defs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>More details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <CustomFieldInputs defs={defs} values={values.customFields} errors={state?.fieldErrors} />
          </CardContent>
        </Card>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton className="h-11 px-6">{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={buttonVariants({ variant: "outline", size: "lg" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
