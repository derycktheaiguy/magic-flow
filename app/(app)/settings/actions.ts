"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/app/form-bits";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { ROLES, tenantQuery } from "@/lib/auth/session";
import { appSettings, customFieldDefs, organizations, profiles } from "@/lib/db/schema";
import { readCustomFields } from "@/lib/extensions/custom-fields";
import { parseManifest } from "@/lib/extensions/manifest";
import { checkLicense } from "@/lib/license/license";
import { isThemeId, readableOn, THEMES } from "@/lib/theme/themes";

const ADMINS = ["owner", "admin"] as const;

export async function setMyThemeAction(theme: string | null) {
  if (theme !== null && !isThemeId(theme)) return;
  await tenantQuery((tx, s) =>
    tx.update(profiles).set({ themeOverride: theme, updatedAt: new Date() }).where(eq(profiles.id, s.profileId)),
  );
  revalidatePath("/", "layout");
}

export async function setMyNavLayoutAction(layout: string) {
  if (layout !== "sidebar" && layout !== "top") return;
  await tenantQuery((tx, s) =>
    tx.update(profiles).set({ navLayout: layout, updatedAt: new Date() }).where(eq(profiles.id, s.profileId)),
  );
  revalidatePath("/", "layout");
}

const companySchema = z.object({
  name: z.string().trim().min(2, "Enter your company name.").max(120),
  brandName: z.string().trim().max(120).optional(),
  brandPrimaryHex: z
    .string()
    .trim()
    .regex(/^(#[0-9a-fA-F]{6})?$/, "Use a 6-digit hex color like #1d4ed8.")
    .optional(),
  defaultTheme: z.enum(THEMES.map((t) => t.id) as [string, ...string[]]),
});

export async function updateCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = companySchema.safeParse({
    name: form.get("name"),
    brandName: form.get("brandName") ?? "",
    brandPrimaryHex: form.get("brandPrimaryHex") ?? "",
    defaultTheme: form.get("defaultTheme"),
  });
  if (!parsed.success)
    return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const { name, brandName, brandPrimaryHex, defaultTheme } = parsed.data;
  if (brandPrimaryHex && !readableOn(brandPrimaryHex))
    return { fieldErrors: { brandPrimaryHex: "Text would be hard to read on this color. Pick a darker or lighter shade." } };

  const result = await tenantQuery(async (tx, s) => {
    const defs = await tx.select().from(customFieldDefs).where(eq(customFieldDefs.entity, "organization"));
    const { values, errors } = readCustomFields(defs, form);
    if (Object.keys(errors).length) return { fieldErrors: Object.fromEntries(Object.entries(errors).map(([k, v]) => [`cf__${k}`, v])) };
    await tx
      .update(organizations)
      .set({
        name,
        brandName: brandName || null,
        brandPrimaryHex: brandPrimaryHex ? brandPrimaryHex.toLowerCase() : null,
        defaultTheme: defaultTheme as never,
        customFields: values,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, s.organizationId));
    await audit(tx, s, "settings.company.update", { type: "organization", id: s.organizationId });
    return { ok: "Saved." };
  }, ADMINS);
  revalidatePath("/", "layout");
  return result;
}

const userSchema = z.object({
  fullName: z.string().trim().min(2, "Enter their name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  role: z.enum(ROLES),
  password: z.string().min(12, "Use at least 12 characters.").max(200),
});

export async function addUserAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = userSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const { fullName, email, role, password } = parsed.data;
  const hash = await hashPassword(password);
  try {
    await tenantQuery(async (tx, s) => {
      const rows = await tx.execute<{ id: string }>(sql`select app.create_user(${email}, ${fullName}, ${role}, ${hash}) as id`);
      await audit(tx, s, "settings.users.create", { type: "profile", id: rows[0].id }, { role });
    }, ADMINS);
  } catch (e) {
    const code = (e as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") return { fieldErrors: { email: "Someone already uses that email." } };
    if (code === "42501") return { error: "Only an owner can add another owner." };
    throw e;
  }
  revalidatePath("/settings/users");
  return { ok: `${fullName} can now sign in with the password you set. Ask them to change it.` };
}

export async function setUserActiveAction(profileId: string, isActive: boolean) {
  await tenantQuery(async (tx, s) => {
    if (profileId === s.profileId) return;
    const [target] = await tx.select({ role: profiles.role }).from(profiles).where(eq(profiles.id, profileId));
    if (!target || (target.role === "owner" && s.role !== "owner")) return;
    await tx.update(profiles).set({ isActive, updatedAt: new Date() }).where(eq(profiles.id, profileId));
    await audit(tx, s, isActive ? "settings.users.activate" : "settings.users.deactivate", { type: "profile", id: profileId });
  }, ADMINS);
  revalidatePath("/settings/users");
}

export async function installManifestAction(_: FormState, form: FormData): Promise<FormState> {
  const r = parseManifest(String(form.get("manifest") ?? ""));
  if (!r.ok) return { error: r.errors.join("\n") };
  const m = r.manifest;
  await tenantQuery(async (tx, s) => {
    for (const [i, f] of m.custom_fields.entries()) {
      const values = {
        label: f.label,
        type: f.type,
        options: f.options ?? {},
        required: f.required ?? false,
        position: i,
        updatedAt: new Date(),
      };
      await tx
        .insert(customFieldDefs)
        .values({ organizationId: s.organizationId, entity: f.entity, key: f.key, ...values })
        .onConflictDoUpdate({ target: [customFieldDefs.organizationId, customFieldDefs.entity, customFieldDefs.key], set: values });
    }
    await audit(tx, s, "extensions.manifest.install", { type: "manifest", id: m.id }, { version: m.version, fields: m.custom_fields.length });
  }, ADMINS);
  revalidatePath("/settings", "layout");
  return { ok: `Installed ${m.name} ${m.version}: ${m.custom_fields.length} field(s).` };
}

export async function removeCustomFieldAction(id: string) {
  await tenantQuery(async (tx, s) => {
    const deleted = await tx.delete(customFieldDefs).where(eq(customFieldDefs.id, id)).returning({ key: customFieldDefs.key });
    if (deleted.length) await audit(tx, s, "settings.fields.remove", { type: "custom_field_def", id }, { key: deleted[0].key });
  }, ADMINS);
  revalidatePath("/settings", "layout");
}

export async function saveLicenseAction(_: FormState, form: FormData): Promise<FormState> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("license") ?? ""));
  } catch {
    return { error: "Paste the whole license file, starting with {." };
  }
  const status = checkLicense(raw);
  if (status.state !== "valid") return { error: status.state === "invalid" ? status.reason : "No license found." };
  await tenantQuery(async (tx, s) => {
    await tx
      .insert(appSettings)
      .values({ id: 1, license: raw })
      .onConflictDoUpdate({ target: appSettings.id, set: { license: raw, updatedAt: new Date() } });
    await audit(tx, s, "license.install", { type: "license", id: status.payload.license_id }, { licensee: status.payload.licensee });
  }, ["owner"]);
  revalidatePath("/settings/license");
  return { ok: `Licensed to ${status.payload.licensee}.` };
}
