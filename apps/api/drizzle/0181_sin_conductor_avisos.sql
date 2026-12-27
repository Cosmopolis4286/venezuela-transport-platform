ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_no_driver' BEFORE 'taxi_picked_up';--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "no_driver_notice_at" timestamp with time zone;