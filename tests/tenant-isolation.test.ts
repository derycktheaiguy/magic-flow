import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { auditLog, customFieldDefs, organizations, profiles } from "@/lib/db/schema";
import { withTenant, type TenantContext } from "@/lib/db/tenant";
import { adminUrl, appUrl } from "./db-urls";

const adminSql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const appSql = postgres(appUrl, { max: 2 });
const db = drizzle(appSql, { schema });

const seeded: Record<"A" | "B", { org: string; owner: string; sales: string }> = {} as never;
const ctx = (k: "A" | "B", role = "owner"): TenantContext => ({
  organizationId: seeded[k].org,
  profileId: role === "owner" ? seeded[k].owner : seeded[k].sales,
  role,
});

// Seeds as the owner role, which bypasses RLS, so both orgs exist side by side.
async function seedOrg(k: "A" | "B") {
  const [org] = await adminSql`insert into organizations (name, slug) values (${"Org " + k}, ${"org-" + k.toLowerCase()}) returning id`;
  const ids: string[] = [];
  for (const role of ["owner", "sales"]) {
    const email = `${role}@${k.toLowerCase()}.test`;
    const [u] = await adminSql`insert into auth_users (email, password_hash) values (${email}, 'x') returning id`;
    await adminSql`insert into profiles (id, organization_id, email, full_name, role)
      values (${u.id}, ${org.id}, ${email}, ${role}, ${role})`;
    ids.push(u.id);
  }
  await adminSql`insert into custom_field_defs (organization_id, entity, key, label, type)
    values (${org.id}, 'organization', 'license_no', 'License #', 'text')`;
  await adminSql`insert into audit_log (organization_id, action) values (${org.id}, 'seed')`;
  seeded[k] = { org: org.id, owner: ids[0], sales: ids[1] };
}

beforeAll(async () => {
  await seedOrg("A");
  await seedOrg("B");
  await adminSql`insert into app_settings (id) values (1)`;
});

afterAll(async () => {
  await appSql.end();
  await adminSql.end();
});

const rejectsWithRls = async (p: Promise<unknown>) => {
  // drizzle wraps driver errors; the Postgres error is on .cause
  const err = (await p.then(() => null, (e) => e)) as { cause?: { code?: string } } | null;
  expect(err, "expected the database to refuse").not.toBeNull();
  expect(["42501"]).toContain(err?.cause?.code);
};

describe("tenant isolation", () => {
  it("reads only the caller's organization rows", async () => {
    await withTenant(db, ctx("A"), async (tx) => {
      const orgs = await tx.select().from(organizations);
      expect(orgs.map((o) => o.id)).toEqual([seeded.A.org]);

      const people = await tx.select().from(profiles);
      expect(people).toHaveLength(2);
      expect(people.every((p) => p.organizationId === seeded.A.org)).toBe(true);

      const fields = await tx.select().from(customFieldDefs);
      expect(fields.every((f) => f.organizationId === seeded.A.org)).toBe(true);

      const audits = await tx.select().from(auditLog);
      expect(audits.every((a) => a.organizationId === seeded.A.org)).toBe(true);
    });
  });

  it("cannot read another organization's rows even when asking for them by id", async () => {
    await withTenant(db, ctx("A"), async (tx) => {
      expect(await tx.select().from(organizations).where(eq(organizations.id, seeded.B.org))).toHaveLength(0);
      expect(await tx.select().from(profiles).where(eq(profiles.organizationId, seeded.B.org))).toHaveLength(0);
    });
  });

  it("cannot write rows into another organization", async () => {
    await rejectsWithRls(
      withTenant(db, ctx("A"), (tx) =>
        tx.insert(customFieldDefs).values({
          organizationId: seeded.B.org,
          entity: "organization",
          key: "sneaky",
          label: "Sneaky",
          type: "text",
        }),
      ),
    );
    await rejectsWithRls(
      withTenant(db, ctx("A"), (tx) => tx.insert(auditLog).values({ organizationId: seeded.B.org, action: "x" })),
    );
  });

  it("cannot update or delete another organization's rows", async () => {
    await withTenant(db, ctx("A"), async (tx) => {
      const updated = await tx
        .update(profiles)
        .set({ fullName: "hijacked" })
        .where(eq(profiles.organizationId, seeded.B.org))
        .returning();
      expect(updated).toHaveLength(0);
      const deleted = await tx.delete(customFieldDefs).where(eq(customFieldDefs.organizationId, seeded.B.org)).returning();
      expect(deleted).toHaveLength(0);
    });
    const [still] = await adminSql`select count(*)::int as n from profiles where organization_id = ${seeded.B.org} and full_name = 'hijacked'`;
    expect(still.n).toBe(0);
  });

  it("cannot move its own rows into another organization", async () => {
    await rejectsWithRls(
      withTenant(db, ctx("A"), (tx) =>
        tx.update(customFieldDefs).set({ organizationId: seeded.B.org }).where(eq(customFieldDefs.organizationId, seeded.A.org)),
      ),
    );
  });

  it("sees nothing without a tenant context", async () => {
    expect(await db.select().from(organizations)).toHaveLength(0);
    expect(await db.select().from(profiles)).toHaveLength(0);
  });

  it("has no direct access to credentials or sessions", async () => {
    await rejectsWithRls(db.execute(sql`select * from auth_users`));
    await rejectsWithRls(db.execute(sql`select * from sessions`));
  });

  it("treats the audit log as append-only", async () => {
    await rejectsWithRls(withTenant(db, ctx("A"), (tx) => tx.execute(sql`update audit_log set action = 'x'`)));
    await rejectsWithRls(withTenant(db, ctx("A"), (tx) => tx.execute(sql`delete from audit_log`)));
  });

  it("limits install settings to the owner role", async () => {
    await withTenant(db, ctx("A", "sales"), async (tx) => {
      expect(await tx.select().from(schema.appSettings)).toHaveLength(0);
    });
    await withTenant(db, ctx("A", "owner"), async (tx) => {
      expect(await tx.select().from(schema.appSettings)).toHaveLength(1);
    });
  });

  it("only lets owners and admins add users, into their own organization", async () => {
    await rejectsWithRls(
      withTenant(db, ctx("A", "sales"), (tx) => tx.execute(sql`select app.create_user('x@a.test', 'X', 'viewer', 'h')`)),
    );
    await rejectsWithRls(
      withTenant(db, { ...ctx("A", "sales"), role: "admin" }, (tx) =>
        tx.execute(sql`select app.create_user('y@a.test', 'Y', 'owner', 'h')`),
      ),
    );
    const id = await withTenant(db, ctx("A"), async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`select app.create_user('z@a.test', 'Z', 'viewer', 'h') as id`);
      return rows[0].id;
    });
    const [row] = await adminSql`select organization_id from profiles where id = ${id}`;
    expect(row.organization_id).toBe(seeded.A.org);
  });

  it("resolves a session to the right organization", async () => {
    await db.execute(sql`select app.create_session('tok-b', ${seeded.B.sales}, now() + interval '1 hour')`);
    const rows = await db.execute<{ organization_id: string; role: string }>(sql`select * from app.resolve_session('tok-b')`);
    expect(rows[0]).toMatchObject({ organization_id: seeded.B.org, role: "sales" });
    await db.execute(sql`select app.create_session('tok-old', ${seeded.B.sales}, now() - interval '1 minute')`);
    expect(await db.execute(sql`select * from app.resolve_session('tok-old')`)).toHaveLength(0);
  });

  it("refuses a second bootstrap once the install has an organization", async () => {
    await rejectsWithRls(db.execute(sql`select * from app.bootstrap_install('Evil', 'evil', 'e@e.test', 'E', 'h')`));
  });
});
