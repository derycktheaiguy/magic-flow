import { FieldError, type FormState } from "@/components/app/form-bits";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native";
import type { Address } from "@/lib/db/schema";
import { label } from "@/lib/crm/shared";

export function TextField({
  name,
  title,
  state,
  defaultValue,
  className,
  ...props
}: { name: string; title: string; state: FormState; defaultValue?: string | null } & Omit<React.ComponentProps<"input">, "defaultValue">) {
  const err = state?.fieldErrors?.[name];
  return (
    <div className={`grid gap-2 ${className ?? ""}`}>
      <Label htmlFor={name}>{title}</Label>
      <Input id={name} name={name} defaultValue={defaultValue ?? ""} aria-invalid={err ? true : undefined} {...props} />
      <FieldError state={state} name={name} />
    </div>
  );
}

export function SelectField({
  name,
  title,
  options,
  defaultValue,
  state,
  empty,
}: {
  name: string;
  title: string;
  options: readonly (string | { value: string; label: string })[];
  defaultValue?: string | null;
  state: FormState;
  empty?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{title}</Label>
      <NativeSelect id={name} name={name} defaultValue={defaultValue ?? ""}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o} value={o}>
              {label(o)}
            </option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </NativeSelect>
      <FieldError state={state} name={name} />
    </div>
  );
}

export function AddressFields({ value, state }: { value: Address; state: FormState }) {
  return (
    <fieldset className="grid gap-4 sm:grid-cols-6">
      <legend className="mb-2 text-sm font-medium">Address</legend>
      <TextField name="address.line1" title="Street" state={state} defaultValue={value.line1} autoComplete="address-line1" className="sm:col-span-4" />
      <TextField name="address.line2" title="Unit" state={state} defaultValue={value.line2} autoComplete="address-line2" className="sm:col-span-2" />
      <TextField name="address.city" title="City" state={state} defaultValue={value.city} autoComplete="address-level2" className="sm:col-span-3" />
      <TextField name="address.state" title="State" state={state} defaultValue={value.state} autoComplete="address-level1" className="sm:col-span-1" />
      <TextField name="address.zip" title="ZIP" state={state} defaultValue={value.zip} autoComplete="postal-code" inputMode="numeric" className="sm:col-span-2" />
    </fieldset>
  );
}

export function TagsField({ defaultValue, suggestions, state }: { defaultValue: string[]; suggestions: string[]; state: FormState }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="tags">Tags</Label>
      <Input id="tags" name="tags" defaultValue={defaultValue.join(", ")} list="tag-suggestions" placeholder="storm, referral, spring" />
      <datalist id="tag-suggestions">
        {suggestions.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <p className="text-sm text-muted-foreground">Separate tags with commas.</p>
      <FieldError state={state} name="tags" />
    </div>
  );
}
