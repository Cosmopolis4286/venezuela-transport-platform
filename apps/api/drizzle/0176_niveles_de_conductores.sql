ALTER TYPE "public"."notification_kind" ADD VALUE 'driver_level_changed' BEFORE 'connection_at_risk';--> statement-breakpoint
ALTER TABLE "driver_level_changes" ADD COLUMN "held" text;--> statement-breakpoint
ALTER TABLE "driver_level_settings" ADD COLUMN "documents_up_to_date" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_levels" ADD COLUMN "commission_discount" numeric(4, 2) DEFAULT '0.00' NOT NULL;