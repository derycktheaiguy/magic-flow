// Reads and validates custom field values against their definitions. Values
// live in the record's custom_fields jsonb; definitions in custom_field_defs.

export type FieldDef = {
  key: string;
  label: string;
  type: string;
  options: unknown;
  required: boolean;
};

export const fieldOptions = (def: FieldDef): string[] => (Array.isArray(def.options) ? (def.options as string[]) : []);

const inputName = (key: string) => `cf__${key}`;
export { inputName as customFieldInputName };

export function readCustomFields(
  defs: FieldDef[],
  form: FormData,
): { values: Record<string, unknown>; errors: Record<string, string> } {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const def of defs) {
    const name = inputName(def.key);
    if (def.type === "checkbox") {
      values[def.key] = form.get(name) === "on";
      continue;
    }
    if (def.type === "multi_select") {
      const picked = form.getAll(name).map(String);
      if (picked.some((p) => !fieldOptions(def).includes(p))) errors[def.key] = "Pick from the list.";
      else if (def.required && picked.length === 0) errors[def.key] = "Required.";
      values[def.key] = picked;
      continue;
    }
    const raw = String(form.get(name) ?? "").trim();
    if (!raw) {
      if (def.required) errors[def.key] = "Required.";
      values[def.key] = null;
      continue;
    }
    switch (def.type) {
      case "number":
      case "money": {
        const n = Number(raw.replace(/[$,]/g, ""));
        if (!Number.isFinite(n)) errors[def.key] = "Enter a number.";
        else values[def.key] = def.type === "money" ? Math.round(n * 100) / 100 : n;
        break;
      }
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) errors[def.key] = "Enter a date.";
        else values[def.key] = raw;
        break;
      case "datetime":
        if (Number.isNaN(Date.parse(raw))) errors[def.key] = "Enter a date and time.";
        else values[def.key] = raw;
        break;
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) errors[def.key] = "Enter an email address.";
        else values[def.key] = raw.toLowerCase();
        break;
      case "url":
        try {
          const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
          values[def.key] = u.toString();
        } catch {
          errors[def.key] = "Enter a web address.";
        }
        break;
      case "picklist":
        if (!fieldOptions(def).includes(raw)) errors[def.key] = "Pick from the list.";
        else values[def.key] = raw;
        break;
      default:
        values[def.key] = raw.slice(0, def.type === "long_text" ? 10000 : 500);
    }
  }
  return { values, errors };
}
