import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "./schema";

export type TenantContext = { organizationId: string; profileId: string; role: string };

type AnyDb = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<AnyDb["transaction"]>[0]>[0];

// Runs fn in a transaction with the tenant context set for RLS. Every
// org-scoped query goes through here; the settings are transaction-local, so a
// pooled connection never carries one request's tenant into the next.
export async function withTenant<T>(db: AnyDb, ctx: TenantContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('app.org_id', ${ctx.organizationId}, true),
      set_config('app.profile_id', ${ctx.profileId}, true),
      set_config('app.role', ${ctx.role}, true)`);
    return fn(tx);
  });
}
