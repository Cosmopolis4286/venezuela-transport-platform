ALTER TYPE "public"."notification_kind" ADD VALUE 'service_suspended';--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "service_notice_reason" text;--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "service_notice_at" timestamp with time zone;