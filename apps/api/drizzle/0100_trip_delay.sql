ALTER TYPE "public"."notification_kind" ADD VALUE 'trip_delayed' BEFORE 'trip_assigned';--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "delay_minutes" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "delay_reason" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "delayed_at" timestamp with time zone;