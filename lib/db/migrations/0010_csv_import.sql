CREATE TYPE "public"."import_entity" AS ENUM('contact', 'company', 'opportunity', 'job', 'task');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('uploaded', 'mapped', 'running', 'done', 'failed', 'rolled_back');--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"entity" "import_entity" NOT NULL,
	"file_name" text NOT NULL,
	"file_key" text NOT NULL,
	"headers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedupe_rule" jsonb DEFAULT '{"match":["email","phone"],"action":"skip"}'::jsonb NOT NULL,
	"status" "import_status" DEFAULT 'uploaded' NOT NULL,
	"rows_total" integer DEFAULT 0 NOT NULL,
	"rows_created" integer DEFAULT 0 NOT NULL,
	"rows_updated" integer DEFAULT 0 NOT NULL,
	"rows_skipped" integer DEFAULT 0 NOT NULL,
	"rows_failed" integer DEFAULT 0 NOT NULL,
	"error_report_key" text,
	"snapshot_key" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"rolled_back_at" timestamp with time zone,
	CONSTRAINT "import_jobs_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "import_jobs_keys_in_org" CHECK ("import_jobs"."file_key" like "import_jobs"."organization_id"::text || '/%')
);
--> statement-breakpoint
ALTER TABLE "import_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "import_mapping_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"name" text NOT NULL,
	"entity" "import_entity" NOT NULL,
	"source_system" text,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_mapping_presets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_creator_same_org" FOREIGN KEY ("organization_id","created_by") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_mapping_presets" ADD CONSTRAINT "import_mapping_presets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_jobs_recent" ON "import_jobs" USING btree ("organization_id","created_at");--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_import_same_org" FOREIGN KEY ("organization_id","import_batch_id") REFERENCES "public"."import_jobs"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_import_same_org" FOREIGN KEY ("organization_id","import_batch_id") REFERENCES "public"."import_jobs"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contacts_import_batch" ON "contacts" USING btree ("import_batch_id");--> statement-breakpoint
CREATE POLICY "import_jobs_tenant_isolation" ON "import_jobs" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "import_mapping_presets_read" ON "import_mapping_presets" AS PERMISSIVE FOR SELECT TO "mf_app" USING (organization_id is null or organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "import_mapping_presets_write" ON "import_mapping_presets" AS PERMISSIVE FOR INSERT TO "mf_app" WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "import_mapping_presets_update" ON "import_mapping_presets" AS PERMISSIVE FOR UPDATE TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "import_mapping_presets_delete" ON "import_mapping_presets" AS PERMISSIVE FOR DELETE TO "mf_app" USING (organization_id = app.current_org());