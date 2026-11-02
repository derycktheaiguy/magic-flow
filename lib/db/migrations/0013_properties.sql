CREATE TYPE "public"."property_type" AS ENUM('single_family', 'multi_family', 'rental', 'condo_townhome', 'commercial', 'church_nonprofit', 'land', 'other');--> statement-breakpoint
ALTER TYPE "public"."activity_subject" ADD VALUE 'property';--> statement-breakpoint
CREATE TABLE "properties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"company_id" uuid,
	"name" text,
	"address" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"neighborhood" text,
	"type" "property_type" DEFAULT 'single_family' NOT NULL,
	"year_built" integer,
	"access_notes" text,
	"notes" text,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"import_batch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "properties_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "properties_year_built" CHECK ("properties"."year_built" is null or "properties"."year_built" between 1600 and 2200)
);
--> statement-breakpoint
ALTER TABLE "properties" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "property_id" uuid;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_contact_same_org" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_company_same_org" FOREIGN KEY ("organization_id","company_id") REFERENCES "public"."companies"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "properties_contact" ON "properties" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "properties_zip" ON "properties" USING btree ("organization_id",left("address"->>'zip', 5));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_property_same_org" FOREIGN KEY ("organization_id","property_id") REFERENCES "public"."properties"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_property" ON "jobs" USING btree ("property_id");--> statement-breakpoint
CREATE POLICY "properties_tenant_isolation" ON "properties" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
-- Backfill: one property per client and site address for jobs that exist already.
INSERT INTO "properties" ("organization_id", "contact_id", "company_id", "address")
SELECT DISTINCT ON (j.organization_id, j.contact_id, lower(trim(j.site_address->>'line1')), left(coalesce(j.site_address->>'zip', ''), 5))
  j.organization_id, j.contact_id, j.company_id, j.site_address
FROM "jobs" j
WHERE coalesce(trim(j.site_address->>'line1'), '') <> '' AND j.property_id IS NULL
ORDER BY j.organization_id, j.contact_id, lower(trim(j.site_address->>'line1')), left(coalesce(j.site_address->>'zip', ''), 5), j.created_at;--> statement-breakpoint
UPDATE "jobs" j SET "property_id" = p.id
FROM "properties" p
WHERE j.property_id IS NULL
  AND p.organization_id = j.organization_id
  AND p.contact_id = j.contact_id
  AND lower(trim(p.address->>'line1')) = lower(trim(j.site_address->>'line1'))
  AND left(coalesce(p.address->>'zip', ''), 5) = left(coalesce(j.site_address->>'zip', ''), 5);
