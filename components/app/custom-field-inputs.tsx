import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { customFieldInputName, fieldOptions, type FieldDef } from "@/lib/extensions/custom-fields";

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30";

// Renders inputs for custom field definitions. Server-rendered; values are read
// back with readCustomFields.
export function CustomFieldInputs({
  defs,
  values,
  errors,
}: {
  defs: FieldDef[];
  values: Record<string, unknown>;
  errors?: Record<string, string>;
}) {
  return defs.map((def) => {
    const name = customFieldInputName(def.key);
    const v = values[def.key];
    const err = errors?.[name];
    const label = (
      <Label htmlFor={name}>
        {def.label}
        {def.required && <span className="text-destructive"> *</span>}
      </Label>
    );
    let control: React.ReactNode;
    switch (def.type) {
      case "checkbox":
        return (
          <label key={def.key} className="flex min-h-10 items-center gap-3 text-sm font-medium">
            <input type="checkbox" name={name} defaultChecked={v === true} className="size-5 accent-primary" />
            {def.label}
          </label>
        );
      case "long_text":
        control = (
          <textarea
            id={name}
            name={name}
            defaultValue={(v as string) ?? ""}
            rows={3}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
          />
        );
        break;
      case "picklist":
        control = (
          <select id={name} name={name} defaultValue={(v as string) ?? ""} className={selectClass}>
            <option value="">—</option>
            {fieldOptions(def).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        );
        break;
      case "multi_select":
        control = (
          <select id={name} name={name} multiple defaultValue={(v as string[]) ?? []} className={`${selectClass} h-auto py-2`}>
            {fieldOptions(def).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        );
        break;
      default: {
        const type =
          { number: "number", money: "number", date: "date", datetime: "datetime-local", email: "email", url: "url", phone: "tel" }[
            def.type
          ] ?? "text";
        control = (
          <Input
            id={name}
            name={name}
            type={type}
            step={def.type === "money" ? "0.01" : def.type === "number" ? "any" : undefined}
            inputMode={def.type === "money" ? "decimal" : undefined}
            defaultValue={v == null ? "" : String(v)}
            aria-invalid={err ? true : undefined}
          />
        );
      }
    }
    return (
      <div key={def.key} className="grid gap-2">
        {label}
        {control}
        {err && <p className="text-sm font-medium text-destructive">{err}</p>}
      </div>
    );
  });
}
