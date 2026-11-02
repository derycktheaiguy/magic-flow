import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db/client";
import { withTenant, type TenantContext, type Tx } from "@/lib/db/tenant";
import { DUMMY_HASH, verifyPassword } from "./password";

export const SESSION_COOKIE = "mf_session";
const SESSION_DAYS = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const ROLES = ["owner", "admin", "manager", "sales", "field", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export type Session = TenantContext & { role: Role };

export async function installIsEmpty(): Promise<boolean> {
  const rows = await db.execute<{ empty: boolean }>(sql`select app.install_is_empty() as empty`);
  return rows[0].empty;
}

export async function signIn(email: string, password: string): Promise<Session | null> {
  const rows = await db.execute<{ profile_id: string; organization_id: string; password_hash: string; is_active: boolean }>(
    sql`select * from app.login_lookup(${email.trim()})`,
  );
  const user = rows[0];
  const ok = await verifyPassword(user?.password_hash ?? DUMMY_HASH, password);
  if (!user || !ok || !user.is_active) return null;
  await startSession(user.profile_id);
  return getSession();
}

export async function startSession(profileId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.execute(sql`select app.create_session(${hashToken(token)}, ${profileId}, ${expires.toISOString()})`);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.execute(sql`select app.delete_session(${hashToken(token)})`);
  jar.delete(SESSION_COOKIE);
}

// Resolves the cookie to a user and tenant once per request.
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await db.execute<{ profile_id: string; organization_id: string; role: Role }>(
    sql`select * from app.resolve_session(${hashToken(token)})`,
  );
  const row = rows[0];
  return row ? { profileId: row.profile_id, organizationId: row.organization_id, role: row.role } : null;
});

export async function requireSession(roles?: readonly Role[]): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (roles && !roles.includes(session.role)) redirect("/");
  return session;
}

// The tenant-scoped database entry point for pages, actions and routes.
export async function tenantQuery<T>(fn: (tx: Tx, session: Session) => Promise<T>, roles?: readonly Role[]) {
  const session = await requireSession(roles);
  return withTenant(db, session, (tx) => fn(tx, session));
}
