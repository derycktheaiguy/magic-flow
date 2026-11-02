CREATE TYPE "public"."client_standing" AS ENUM('good', 'watch', 'do_not_service');--> statement-breakpoint
CREATE TYPE "public"."email_consent" AS ENUM('unknown', 'subscribed', 'unsubscribed');--> statement-breakpoint
CREATE TYPE "public"."sms_consent" AS ENUM('unknown', 'consented', 'opted_out');--> statement-breakpoint
CREATE TABLE "audiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"filters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "audiences_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "audiences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "standing" "client_standing" DEFAULT 'good' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "standing_reason" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "email_consent" "email_consent" DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "sms_consent" "sms_consent" DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "audiences" ADD CONSTRAINT "audiences_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audiences" ADD CONSTRAINT "audiences_creator_same_org" FOREIGN KEY ("organization_id","created_by") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "audiences_tenant_isolation" ON "audiences" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());