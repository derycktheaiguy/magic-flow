import type { z } from "zod";

// Maps zod issues to { "address.city": "message" }, the shape FieldError reads.
export const zodFieldErrors = (error: z.ZodError) =>
  Object.fromEntries(error.issues.map((i) => [i.path.join("."), i.message]));

// Prefixes custom field errors with their input names; null when there are none.
export const customFieldErrors = (errors: Record<string, string>) =>
  Object.keys(errors).length ? Object.fromEntries(Object.entries(errors).map(([k, v]) => [`cf__${k}`, v])) : null;

// The raw submission, for echoing back with errors (see FormState.values).
export function formValues(form: FormData) {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const all = form.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = all.length > 1 ? all : (all[0] ?? "");
  }
  return out;
}
