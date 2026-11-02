CREATE TYPE "public"."nav_layout" AS ENUM('sidebar', 'top');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "nav_layout" "nav_layout" DEFAULT 'sidebar' NOT NULL;