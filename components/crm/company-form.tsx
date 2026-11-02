"use client";

import Link from "next/link";
import { useActionState, useMemo } from "react";
import { CustomFieldInputs } from "@/components/app/custom-field-inputs";
import { FieldError, FormMessage, SubmitButton, type FormState } from "@/components/app/form-bits";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/native";
import { COMPANY_TYPES } from "@/lib/crm/shared";
import type { FieldDef } from "@/lib/extensions/custom-fields";
import { fromSubmitted, type CompanyFormValues } from "./form-values";
import { AddressFields, SelectField, TagsField, TextField } from "./form-parts";

export function CompanyForm({
  action,
  values: initial,
  tagSuggestions,
  defs,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: CompanyFormValues;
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
      <Card>
        <CardHeader>
          <CardTitle>Company</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <TextField name="name" title="Name" state={state} defaultValue={values.name} autoComplete="off" required className="sm:col-span-2" />
          <SelectField name="type" title="Type" state={state} defaultValue={values.type} options={COMPANY_TYPES} />
          <TextField name="industry" title="Industry or trade" state={state} defaultValue={values.industry} placeholder="Roofing supply" />
          <TextField name="phone" title="Phone" type="tel" state={state} defaultValue={values.phone} />
          <TextField name="website" title="Website" state={state} defaultValue={values.website} placeholder="example.com" />
          <div className="sm:col-span-2">
            <TagsField defaultValue={values.tags} suggestions={tagSuggestions} state={state} />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={4} defaultValue={values.notes ?? ""} />
            <FieldError state={state} name="notes" />
          </div>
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
