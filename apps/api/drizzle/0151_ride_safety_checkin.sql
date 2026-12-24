ALTER TYPE "public"."notification_kind" ADD VALUE 'ride_checkin' BEFORE 'driver_quality';--> statement-breakpoint
ALTER TABLE "safety_incidents" ADD COLUMN "automatic" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "checkin_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "checkin_answered_at" timestamp with time zone;