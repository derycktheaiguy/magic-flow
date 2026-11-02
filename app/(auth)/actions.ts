"use server";

import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/app/form-bits";
import { hashPassword } from "@/lib/auth/password";
import { installIsEmpty, signIn, signOut, startSession } from "@/lib/auth/session";
import { db } from "@/lib/db/client";

const setupSchema = z.object({
  company: z.string().trim().min(2, "Enter your company name.").max(120),
  fullName: z.string().trim().min(2, "Enter your name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(12, "Use at least 12 characters.").max(200),
});

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "company";

const fieldErrors = (e: z.ZodError) =>
  Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message]));

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = setupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  if (!(await installIsEmpty())) redirect("/login");
  const { company, fullName, email, password } = parsed.data;
  const rows = await db.execute<{ profile_id: string }>(
    sql`select * from app.bootstrap_install(${company}, ${slugify(company)}, ${email}, ${fullName}, ${await hashPassword(password)})`,
  );
  await startSession(rows[0].profile_id);
  redirect("/");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const session = await signIn(email, password);
  if (!session) return { error: "That email and password do not match." };
  redirect("/");
}

export async function signOutAction() {
  await signOut();
  redirect("/login");
}
