CREATE TYPE "public"."payment_method" AS ENUM('cash', 'financed', 'insurance');--> statement-breakpoint
CREATE TYPE "public"."settlement_basis" AS ENUM('acv', 'rcv');--> statement-breakpoint
CREATE TABLE "adjusters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"carrier_id" uuid,
	"name" text NOT NULL,
	"phone" text,
	"phone_ext" text,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "adjusters_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "adjusters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_money_positive";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "payment_method" "payment_method";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "carrier_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "claim_number" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "policy_number" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "date_of_loss" date;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "deductible" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "settlement_basis" "settlement_basis";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "field_adjuster_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "desk_adjuster_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "supervisor_adjuster_id" uuid;--> statement-breakpoint
ALTER TABLE "adjusters" ADD CONSTRAINT "adjusters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjusters" ADD CONSTRAINT "adjusters_carrier_same_org" FOREIGN KEY ("organization_id","carrier_id") REFERENCES "public"."companies"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adjusters_org_name" ON "adjusters" USING btree ("organization_id",lower("name"));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_carrier_same_org" FOREIGN KEY ("organization_id","carrier_id") REFERENCES "public"."companies"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_field_adjuster_same_org" FOREIGN KEY ("organization_id","field_adjuster_id") REFERENCES "public"."adjusters"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_desk_adjuster_same_org" FOREIGN KEY ("organization_id","desk_adjuster_id") REFERENCES "public"."adjusters"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_supervisor_same_org" FOREIGN KEY ("organization_id","supervisor_adjuster_id") REFERENCES "public"."adjusters"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_money_positive" CHECK (("jobs"."contract_value" is null or "jobs"."contract_value" >= 0) and ("jobs"."budget" is null or "jobs"."budget" >= 0) and ("jobs"."deductible" is null or "jobs"."deductible" >= 0));--> statement-breakpoint
CREATE POLICY "adjusters_tenant_isolation" ON "adjusters" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());