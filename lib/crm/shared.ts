import { z } from "zod";
import type { Address, AlternateContact } from "@/lib/db/schema";

export const COMPANY_TYPES = ["customer", "subcontractor", "supplier", "insurance_carrier", "other"] as const;
export const CONTACT_TYPES = ["lead", "customer", "past_client"] as const;
export const LIFECYCLE_STAGES = ["new", "contacted", "qualified", "estimating", "proposal", "won", "lost", "dormant"] as const;
export const CONTACT_SOURCES = ["website_chatbot", "voice_agent", "manual", "referral", "import", "other"] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];
export const STANDINGS = ["good", "watch", "do_not_service"] as const;
export const EMAIL_CONSENTS = ["unknown", "subscribed", "unsubscribed"] as const;
export const SMS_CONSENTS = ["unknown", "consented", "opted_out"] as const;

export const LABELS: Record<string, string> = {
  customer: "Customer",
  subcontractor: "Subcontractor",
  supplier: "Supplier",
  insurance_carrier: "Insurance carrier",
  other: "Other",
  lead: "Lead",
  past_client: "Past client",
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  estimating: "Estimating",
  proposal: "Proposal",
  won: "Won",
  lost: "Lost",
  dormant: "Dormant",
  website_chatbot: "Website chatbot",
  voice_agent: "Voice agent",
  manual: "Manual entry",
  referral: "Referral",
  import: "Import",
  good: "Good client",
  watch: "Be careful",
  do_not_service: "Do not serve",
  unknown: "Not asked yet",
  subscribed: "Yes, send marketing email",
  unsubscribed: "Unsubscribed",
  consented: "Agreed to marketing texts",
  opted_out: "Opted out of texts",
};
export const label = (v: string) => LABELS[v] ?? v;

// Who may change CRM records, and who may add notes to them.
export const CRM_EDITORS = ["owner", "admin", "manager", "sales"] as const;
export const CRM_NOTE_TAKERS = ["owner", "admin", "manager", "sales", "field"] as const;

export const contactName = (c: { firstName: string; lastName: string | null }) =>
  [c.firstName, c.lastName].filter(Boolean).join(" ");

// Escapes LIKE wildcards in user search input.
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email.")
  .transform((v) => v || null);

const optionalId = z
  .string()
  .trim()
  .refine((v) => !v || z.uuid().safeParse(v).success, "Pick from the list.")
  .transform((v) => v || null);

export const addressSchema = z
  .object({
    line1: optional(200),
    line2: optional(200),
    city: optional(100),
    state: optional(50),
    zip: optional(20),
  })
  .transform((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v)) as Address);

export const tagListSchema = z
  .string()
  .max(1000)
  .transform((v) => [...new Set(v.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 20))
  .pipe(z.array(z.string().max(40, "Keep tags under 40 characters.")));

export const MAX_ALTERNATES = 6;

// Blank rows are dropped; a row with any detail needs a name.
export const alternatesSchema = z
  .array(
    z
      .object({ name: optional(120), relationship: optional(60), phone: optional(40), email: optionalEmail })
      .superRefine((r, ctx) => {
        if (!r.name && (r.relationship || r.phone || r.email)) ctx.addIssue({ code: "custom", path: ["name"], message: "Add their name." });
      }),
  )
  .max(MAX_ALTERNATES)
  .transform((rows) =>
    rows
      .filter((r) => r.name)
      .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v)) as AlternateContact),
  );

export const contactInput = z.object({
  firstName: z.string().trim().min(1, "Enter a first name.").max(100),
  lastName: optional(100),
  email: optionalEmail,
  phone: optional(40),
  secondaryPhone: optional(40),
  alternateContacts: alternatesSchema,
  companyId: optionalId,
  ownerId: optionalId,
  type: z.enum(CONTACT_TYPES),
  lifecycleStage: z.enum(LIFECYCLE_STAGES),
  source: z.enum(CONTACT_SOURCES),
  address: addressSchema,
  tags: tagListSchema,
  standing: z.enum(STANDINGS).default("good"),
  standingReason: optional(500),
  emailConsent: z.enum(EMAIL_CONSENTS).default("unknown"),
  smsConsent: z.enum(SMS_CONSENTS).default("unknown"),
});
export type ContactInput = z.infer<typeof contactInput>;

export const companyInput = z.object({
  name: z.string().trim().min(1, "Enter the company name.").max(160),
  website: optional(300),
  phone: optional(40),
  type: z.enum(COMPANY_TYPES),
  industry: optional(100),
  notes: optional(5000),
  address: addressSchema,
  tags: tagListSchema,
});
export type CompanyInput = z.infer<typeof companyInput>;

// Reads the shared address inputs (address.line1, address.city, ...) from a form.
export const formAddress = (form: FormData) =>
  Object.fromEntries(["line1", "line2", "city", "state", "zip"].map((k) => [k, String(form.get(`address.${k}`) ?? "")]));

// Reads the alternate contact rows (alt.0.name, alt.0.phone, ...) from a form.
// Blank rows stay in place so error paths line up with the rows on screen.
export const formAlternates = (form: FormData) =>
  Array.from({ length: MAX_ALTERNATES }, (_, i) =>
    Object.fromEntries(["name", "relationship", "phone", "email"].map((k) => [k, String(form.get(`alt.${i}.${k}`) ?? "")])),
  );

export const formatAddress = (a: Address) =>
  [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(", "), a.zip].filter(Boolean).join(" · ");

export const isUuid = (v: string) => z.uuid().safeParse(v).success;
