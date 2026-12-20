ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_expired' BEFORE 'trip_departed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_picked_up' BEFORE 'trip_departed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_cancelled' BEFORE 'trip_departed';--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "expired_notice_at" timestamp with time zone;