CREATE TYPE "public"."ai_kind" AS ENUM('chat', 'embedding');--> statement-breakpoint
CREATE TYPE "public"."ai_provider" AS ENUM('ollama', 'ollama_cloud', 'openai', 'deepseek', 'openrouter', 'custom');--> statement-breakpoint
CREATE TYPE "public"."ai_role" AS ENUM('system', 'user', 'assistant', 'tool');--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"title" text DEFAULT 'New chat' NOT NULL,
	"subject_type" "activity_subject",
	"subject_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_conversations_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" "ai_role" NOT NULL,
	"content" text NOT NULL,
	"tokens" integer,
	"model_used" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_provider_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"label" text NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"base_url" text NOT NULL,
	"api_key_enc" text,
	"key_hint" text,
	"model" text NOT NULL,
	"kind" "ai_kind" DEFAULT 'chat' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"last_tested_at" timestamp with time zone,
	"last_test_ok" boolean,
	"last_test_message" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_provider_configs_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "ai_provider_configs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_profile_same_org" FOREIGN KEY ("organization_id","profile_id") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_same_org" FOREIGN KEY ("organization_id","conversation_id") REFERENCES "public"."ai_conversations"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_provider_configs" ADD CONSTRAINT "ai_provider_configs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_provider_configs" ADD CONSTRAINT "ai_provider_configs_creator_same_org" FOREIGN KEY ("organization_id","created_by") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_conversations_mine" ON "ai_conversations" USING btree ("profile_id","updated_at");--> statement-breakpoint
CREATE INDEX "ai_messages_conversation" ON "ai_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_provider_configs_one_default" ON "ai_provider_configs" USING btree ("organization_id","kind") WHERE "ai_provider_configs"."is_default";--> statement-breakpoint
CREATE POLICY "ai_conversations_owner" ON "ai_conversations" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org() and profile_id = app.current_profile()) WITH CHECK (organization_id = app.current_org() and profile_id = app.current_profile());--> statement-breakpoint
CREATE POLICY "ai_messages_owner" ON "ai_messages" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org() and exists (select 1 from ai_conversations c where c.id = conversation_id and c.profile_id = app.current_profile())) WITH CHECK (organization_id = app.current_org() and exists (select 1 from ai_conversations c where c.id = conversation_id and c.profile_id = app.current_profile()));--> statement-breakpoint
CREATE POLICY "ai_provider_configs_tenant_isolation" ON "ai_provider_configs" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());