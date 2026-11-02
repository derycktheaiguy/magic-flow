import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

// Runs as the database owner. The app itself never holds these privileges.
const sql = postgres(process.env.DATABASE_ADMIN_URL!, { max: 1, onnotice: () => {} });
await migrate(drizzle(sql), { migrationsFolder: "lib/db/migrations" });
await sql.end();
console.log("migrations applied");
