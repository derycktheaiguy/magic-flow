import type { Address, AlternateContact } from "@/lib/db/schema";
import type { FieldDef } from "@/lib/extensions/custom-fields";

// Form values and blank defaults. Kept out of the "use client" form modules so
// server pages can import the defaults as plain objects.

export type ContactFormValues = {
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  secondaryPhone: string | null;
  alternateContacts: AlternateContact[];
  companyId: string | null;
  ownerId: string | null;
  type: string;
  lifecycleStage: string;
  source: string;
  address: Address;
  tags: string[];
  customFields: Record<string, unknown>;
  standing: string;
  standingReason: string | null;
  emailConsent: string;
  smsConsent: string;
};

export const EMPTY_CONTACT: ContactFormValues = {
  firstName: "",
  lastName: null,
  email: null,
  phone: null,
  secondaryPhone: null,
  alternateContacts: [],
  companyId: null,
  ownerId: null,
  type: "lead",
  lifecycleStage: "new",
  source: "manual",
  address: {},
  tags: [],
  customFields: {},
  standing: "good",
  standingReason: null,
  emailConsent: "unknown",
  smsConsent: "unknown",
};

export type CompanyFormValues = {
  name: string;
  website: string | null;
  phone: string | null;
  type: string;
  industry: string | null;
  notes: string | null;
  address: Address;
  tags: string[];
  customFields: Record<string, unknown>;
};

export const EMPTY_COMPANY: CompanyFormValues = {
  name: "",
  website: null,
  phone: null,
  type: "customer",
  industry: null,
  notes: null,
  address: {},
  tags: [],
  customFields: {},
};

// Rebuilds form values from a rejected submission so the form shows what the
// user typed instead of resetting.
export function fromSubmitted<T extends { address: Address; tags: string[]; customFields: Record<string, unknown> }>(
  base: T,
  submitted: Record<string, string | string[]> | undefined,
  defs: FieldDef[],
): T {
  if (!submitted) return base;
  const one = (k: string) => {
    const v = submitted[k];
    return Array.isArray(v) ? v[0] : (v ?? "");
  };
  const out: Record<string, unknown> = { ...base };
  for (const k of Object.keys(base)) if (k in submitted && typeof submitted[k] === "string") out[k] = submitted[k];
  out.address = Object.fromEntries(["line1", "line2", "city", "state", "zip"].map((k) => [k, one(`address.${k}`)]));
  if ("alternateContacts" in base)
    out.alternateContacts = [...new Set(Object.keys(submitted).flatMap((k) => k.match(/^alt\.(\d+)\./)?.[1] ?? []))]
      .sort((a, b) => +a - +b)
      .map((i) => ({ name: one(`alt.${i}.name`), relationship: one(`alt.${i}.relationship`), phone: one(`alt.${i}.phone`), email: one(`alt.${i}.email`) }));
  out.tags = one("tags").split(",").map((t) => t.trim()).filter(Boolean);
  out.customFields = Object.fromEntries(
    defs.map((d) => {
      const v = submitted[`cf__${d.key}`];
      if (d.type === "checkbox") return [d.key, v === "on"];
      if (d.type === "multi_select") return [d.key, v === undefined ? [] : [v].flat()];
      return [d.key, one(`cf__${d.key}`)];
    }),
  );
  return out as T;
}
