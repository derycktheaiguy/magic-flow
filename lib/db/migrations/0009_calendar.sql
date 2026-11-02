CREATE TYPE "public"."attendee_response" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('appointment', 'site_visit', 'inspection', 'install', 'crew', 'delivery', 'follow_up', 'meeting', 'other');--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"type" "event_type" DEFAULT 'appointment' NOT NULL,
	"subject_type" "activity_subject",
	"subject_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"all_day" boolean DEFAULT false NOT NULL,
	"location" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "calendar_events_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "calendar_events_ends_after_start" CHECK ("calendar_events"."ends_at" >= "calendar_events"."starts_at"),
	CONSTRAINT "calendar_events_subject_pair" CHECK (("calendar_events"."subject_type" is null) = ("calendar_events"."subject_id" is null))
);
--> statement-breakpoint
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_attendees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"profile_id" uuid,
	"external_name" text,
	"external_email" text,
	"response" "attendee_response" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_attendees_someone" CHECK ("event_attendees"."profile_id" is not null or "event_attendees"."external_name" is not null or "event_attendees"."external_email" is not null)
);
--> statement-breakpoint
ALTER TABLE "event_attendees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_creator_same_org" FOREIGN KEY ("organization_id","created_by") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_event_same_org" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."calendar_events"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_profile_same_org" FOREIGN KEY ("organization_id","profile_id") REFERENCES "public"."profiles"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_events_range" ON "calendar_events" USING btree ("organization_id","starts_at");--> statement-breakpoint
CREATE INDEX "calendar_events_subject" ON "calendar_events" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_attendees_person" ON "event_attendees" USING btree ("event_id","profile_id") WHERE "event_attendees"."profile_id" is not null;--> statement-breakpoint
CREATE INDEX "event_attendees_profile" ON "event_attendees" USING btree ("profile_id");--> statement-breakpoint
CREATE POLICY "calendar_events_tenant_isolation" ON "calendar_events" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());--> statement-breakpoint
CREATE POLICY "event_attendees_tenant_isolation" ON "event_attendees" AS PERMISSIVE FOR ALL TO "mf_app" USING (organization_id = app.current_org()) WITH CHECK (organization_id = app.current_org());