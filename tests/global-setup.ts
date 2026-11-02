import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { adminUrl, maintenanceUrl, TEST_DB } from "./db-urls";

export default async function setup() {
  const maint = postgres(maintenanceUrl, { max: 1, onnotice: () => {} });
  await maint.unsafe(`drop database if exists ${TEST_DB} with (force)`);
  await maint.unsafe(`create database ${TEST_DB}`);
  await maint.end();

  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await migrate(drizzle(admin), { migrationsFolder: "lib/db/migrations" });
  await admin.end();
}
