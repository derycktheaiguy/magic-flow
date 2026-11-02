import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// The app connects as magicflow_app, a non-owner role that cannot bypass RLS.
// Reuse one pool across dev hot reloads.
const globalForDb = globalThis as unknown as { mfSql?: postgres.Sql };
const client = globalForDb.mfSql ?? postgres(process.env.DATABASE_URL!, { max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.mfSql = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
