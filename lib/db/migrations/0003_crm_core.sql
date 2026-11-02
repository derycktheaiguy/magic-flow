CREATE TYPE "public"."activity_subject" AS ENUM('contact', 'company', 'job', 'opportunity');--> statement-breakpoint
CREATE TYPE "public"."activity_type" AS ENUM('note', 'call', 'email', 'sms', 'meeting', 'status_change', 'system');--> statement-breakpoint
CREATE TYPE "public"."company_type" AS ENUM('customer', 'subcontractor', 'supplier', 'insurance_carrier', 'other');--> statement-breakpoint
CREATE TYPE "public"."contact_source" AS ENUM('website_chatbot', 'voice_agent', 'manual', 'referral', 'import', 'other');--> statement-breakpoint
CREATE TYPE "public"."contact_type" AS ENUM('lead', 'customer', 'past_client');--> statement-breakpoint
CREATE TYPE "public"."lifecycle_stage" AS ENUM('new', 'contacted', 'qualified', 'estimating', 'proposal', 'won', 'lost', 'dormant');--> statement-breakpoint
CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_id" uuid,
	"subject_type" "activity_subject" NOT NULL,
	"subject_id" uuid NOT NULL,
	"type" "activity_type" DEFAULT 'note' NOT NULL,
	"body" text,
	"mentions" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"website" text,
	"phone" text,
	"address" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"type" "company_type" DEFAULT 'customer' NOT NULL,
	"industry" text,
	"notes" text,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"import_batch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "companies_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"company_id" uuid,
	"first_name" text NOT NULL,
	"last_name" text,
	"email" text,
	"phone" text,
	"secondary_phone" text,
	"address" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"type" "contact_type" DEFAULT 'lead' NOT NULL,
	"lifecycle_stage" "lifecycle_stage" DEFAULT 'new' NOT NULL,
	"source" "contact_source" DEFAULT 'manual' NOT NULL,
	"owner_id" uuid,
	"ai_score" numeric(5, 2),
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"import_batch_id" uuid,
	"last_activity_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "contacts_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "contacts_ai_score_range" CHECK ("contacts"."ai_score" is null or "contacts"."ai_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "taggables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"subject_type" "activity_subject" NOT NULL,
	"subject_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "taggables" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_org_id" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_same_org" FOREIGN KEY ("organization_id","actor_id") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_company_same_org" FOREIGN KEY ("organization_id","company_id") REFERENCES "public"."companies"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_owner_same_org" FOREIGN KEY ("organization_id","owner_id") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taggables" ADD CONSTRAINT "taggables_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taggables" ADD CONSTRAINT "taggables_tag_same_org" FOREIGN KEY ("organization_id","tag_id") REFERENCES "public"."tags"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_subject" ON "activities" USING btree ("subject_type","subject_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_mentions" ON "activities" USING gin ("mentions");--> statement-breakpoint
CREATE INDEX "companies_org_name" ON "companies" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "contacts_org_name" ON "contacts" USING btree ("organization_id","last_name","first_name");--> statement-breakpoint
CREATE INDEX "contacts_org_stage" ON "contacts" USING btree ("organization_id","lifecycle_stage");--> statement-breakpoint
CREATE INDEX "contacts_company" ON "contacts" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "taggables_unique" ON "taggables" USING btree ("tag_id","subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "taggables_subject" ON "taggables" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_org_name" ON "tags" USING btree ("organization_id",lower("name"));--> statement-breakpoint
CREATE POLICY "activities_tenant_isolation" ON "activities" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "companies_tenant_isolation" ON "companies" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "contacts_tenant_isolation" ON "contacts" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "taggables_tenant_isolation" ON "taggables" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "tags_tenant_isolation" ON "tags" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());