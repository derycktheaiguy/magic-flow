"use client";

import { useActionState } from "react";
import { CustomFieldInputs } from "@/components/app/custom-field-inputs";
import { FieldError, FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FieldDef } from "@/lib/extensions/custom-fields";
import { THEMES, themeTokens } from "@/lib/theme/themes";
import { updateCompanyAction } from "../actions";

type Org = { name: string; brandName: string; brandPrimaryHex: string; defaultTheme: string; customFields: Record<string, unknown> };

const oklch = ([l, c, h]: readonly number[]) => `oklch(${l} ${c} ${h})`;

export function CompanyForm({ org, defs }: { org: Org; defs: FieldDef[] }) {
  const [state, action] = useActionState(updateCompanyAction, undefined);
  return (
    <form action={action} className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Company profile</CardTitle>
          <CardDescription>How your company shows up across Magic Flow.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="name">Company name</Label>
            <Input id="name" name="name" defaultValue={org.name} required />
            <FieldError state={state} name="name" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="brandName">Brand name (optional)</Label>
            <Input id="brandName" name="brandName" defaultValue={org.brandName} placeholder="Shown in the app instead" />
          </div>
          {defs.length > 0 && (
            // React resets the form after a save; remount on new values so selects show what was stored.
            <div key={JSON.stringify(org.customFields)} className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
              <CustomFieldInputs defs={defs} values={org.customFields} errors={state?.fieldErrors} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Theme and brand</CardTitle>
          <CardDescription>The company default. Each person can still pick their own theme from their account menu.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <legend className="sr-only">Default theme</legend>
            {THEMES.map((t) => {
              const tk = themeTokens(t.id);
              return (
                <label
                  key={t.id}
                  className="cursor-pointer rounded-xl border-2 border-transparent p-1 has-checked:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                >
                  <input
                    type="radio"
                    name="defaultTheme"
                    value={t.id}
                    aria-label={t.label}
                    defaultChecked={org.defaultTheme === t.id}
                    className="sr-only"
                  />
                  <span className="block overflow-hidden rounded-lg border" style={{ background: oklch(tk.background) }}>
                    <span className="flex h-16 flex-col justify-end gap-1 p-2">
                      <span className="h-2 w-3/4 rounded" style={{ background: oklch(tk.foreground), opacity: 0.8 }} />
                      <span className="h-5 w-1/2 rounded" style={{ background: oklch(tk.primary) }} />
                    </span>
                  </span>
                  <span className="mt-1 block text-center text-sm font-medium">{t.label}</span>
                </label>
              );
            })}
          </fieldset>
          <div className="grid max-w-xs gap-2">
            <Label htmlFor="brandPrimaryHex">Brand color (optional)</Label>
            <Input id="brandPrimaryHex" name="brandPrimaryHex" defaultValue={org.brandPrimaryHex} placeholder="#1d4ed8" />
            <p className="text-sm text-muted-foreground">Replaces the button color. Colors that would make text hard to read are refused.</p>
            <FieldError state={state} name="brandPrimaryHex" />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>Save changes</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
