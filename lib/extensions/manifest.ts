import { z } from "zod";
import { UI_SLOTS } from "./slots";

export const CUSTOM_FIELD_ENTITIES = ["organization", "company", "contact", "opportunity", "job", "task", "estimate"] as const;
export const CUSTOM_FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "money",
  "date",
  "datetime",
  "picklist",
  "multi_select",
  "checkbox",
  "url",
  "phone",
  "email",
] as const;

const slug = z.string().regex(/^[a-z][a-z0-9-]{1,48}$/, "lowercase letters, digits and dashes");
const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,48}$/, "lowercase letters, digits and underscores");

export const customFieldSchema = z
  .object({
    entity: z.enum(CUSTOM_FIELD_ENTITIES),
    key: fieldKey,
    label: z.string().min(1).max(80),
    type: z.enum(CUSTOM_FIELD_TYPES),
    options: z.array(z.string().min(1).max(80)).max(100).optional(),
    required: z.boolean().optional(),
  })
  .strict()
  .refine((f) => !["picklist", "multi_select"].includes(f.type) || (f.options?.length ?? 0) > 0, {
    message: "picklist and multi_select fields need options",
    path: ["options"],
  });

// Manifest v1. Phase 0 installs custom fields; the other sections are accepted
// by the format but rejected until their engines ship.
export const manifestSchema = z
  .object({
    id: slug,
    name: z.string().min(1).max(80),
    version: z.string().regex(/^\d+\.\d+\.\d+$/, "semver like 1.0.0"),
    sdk: z.string().default("^1.0.0"),
    tier: z.literal(1),
    description: z.string().max(500).optional(),
    permissions: z.array(z.string()).default([]),
    custom_fields: z.array(customFieldSchema).max(200).default([]),
    custom_objects: z.array(z.unknown()).max(0, "custom record types arrive in Phase 1").optional(),
    automations: z.array(z.unknown()).max(0, "automations arrive in Phase 1").optional(),
    views: z.array(z.unknown()).max(0, "saved views arrive in Phase 1").optional(),
    ui: z
      .array(z.object({ slot: z.enum(UI_SLOTS), label: z.string(), view: z.string() }))
      .max(0, "UI slots arrive with the first record screens in Phase 1")
      .optional(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    m.custom_fields.forEach((f, i) => {
      const k = `${f.entity}.${f.key}`;
      if (seen.has(k)) ctx.addIssue({ code: "custom", message: `duplicate field ${k}`, path: ["custom_fields", i, "key"] });
      seen.add(k);
    });
  });

export type Manifest = z.infer<typeof manifestSchema>;

export function parseManifest(text: string): { ok: true; manifest: Manifest } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["That is not valid JSON."] };
  }
  const r = manifestSchema.safeParse(json);
  if (r.success) return { ok: true, manifest: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join(".") || "manifest"}: ${i.message}`) };
}
