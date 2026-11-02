-- Lets note_extractions point at a note in the same organization.
ALTER TABLE "activities" ADD CONSTRAINT "activities_org_id" UNIQUE("organization_id","id");--> statement-breakpoint
CREATE TYPE "public"."ai_memory_kind" AS ENUM('fact', 'preference', 'pattern', 'warning');--> statement-breakpoint
CREATE TYPE "public"."ai_memory_scope" AS ENUM('org', 'contact', 'company', 'job', 'profile');--> statement-breakpoint
CREATE TYPE "public"."ai_memory_source" AS ENUM('note', 'outcome', 'conversation', 'user');--> statement-breakpoint
CREATE TYPE "public"."ai_memory_status" AS ENUM('active', 'rejected', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."embedding_owner" AS ENUM('contact', 'job', 'document', 'activity', 'note', 'ai_memory');--> statement-breakpoint
CREATE TYPE "public"."note_extraction_status" AS ENUM('pending', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "ai_memories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"scope" "ai_memory_scope" NOT NULL,
	"subject_id" uuid,
	"kind" "ai_memory_kind" DEFAULT 'fact' NOT NULL,
	"body" text NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"support" integer DEFAULT 1 NOT NULL,
	"contradict" integer DEFAULT 0 NOT NULL,
	"confidence" numeric(3, 2) DEFAULT '0.70' NOT NULL,
	"source" "ai_memory_source" DEFAULT 'note' NOT NULL,
	"status" "ai_memory_status" DEFAULT 'active' NOT NULL,
	"superseded_by" uuid,
	"confirmed_by" uuid,
	"last_used_at" timestamp with time zone,
	"use_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_memories_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "ai_memories_subject_scope" CHECK (("ai_memories"."scope" = 'org') = ("ai_memories"."subject_id" is null)),
	CONSTRAINT "ai_memories_confidence_range" CHECK ("ai_memories"."confidence" between 0 and 1)
);
--> statement-breakpoint
ALTER TABLE "ai_memories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "embeddings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"owner_type" "embedding_owner" NOT NULL,
	"owner_id" uuid NOT NULL,
	"chunk" text NOT NULL,
	"embedding" vector NOT NULL,
	"model" text NOT NULL,
	"dims" integer NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "embeddings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "note_extractions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"activity_id" uuid NOT NULL,
	"status" "note_extraction_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"memory_count" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_extractions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_confirmer_same_org" FOREIGN KEY ("organization_id","confirmed_by") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_superseded_same_org" FOREIGN KEY ("organization_id","superseded_by") REFERENCES "public"."ai_memories"("organization_id","id") ON DELETE set null ("superseded_by") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "embeddings" ADD CONSTRAINT "embeddings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_extractions" ADD CONSTRAINT "note_extractions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_extractions" ADD CONSTRAINT "note_extractions_activity_same_org" FOREIGN KEY ("organization_id","activity_id") REFERENCES "public"."activities"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_memories_subject" ON "ai_memories" USING btree ("scope","subject_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "embeddings_owner_model" ON "embeddings" USING btree ("organization_id","owner_type","owner_id","model");--> statement-breakpoint
CREATE INDEX "embeddings_model" ON "embeddings" USING btree ("organization_id","model","owner_type");--> statement-breakpoint
CREATE UNIQUE INDEX "note_extractions_activity" ON "note_extractions" USING btree ("organization_id","activity_id");--> statement-breakpoint
CREATE INDEX "note_extractions_status" ON "note_extractions" USING btree ("organization_id","status","updated_at");--> statement-breakpoint
CREATE POLICY "ai_memories_tenant_isolation" ON "ai_memories" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "embeddings_tenant_isolation" ON "embeddings" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "note_extractions_tenant_isolation" ON "note_extractions" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());
