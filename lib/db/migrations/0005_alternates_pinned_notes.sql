ALTER TABLE "activities" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "alternate_contacts" jsonb DEFAULT '[]'::jsonb NOT NULL;