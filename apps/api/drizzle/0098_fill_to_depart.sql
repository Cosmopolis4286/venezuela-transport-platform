ALTER TYPE "public"."notification_kind" ADD VALUE 'trip_filled' BEFORE 'trip_assigned';--> statement-breakpoint
ALTER TABLE "route_schedules" ADD COLUMN "min_passengers" smallint;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "filled_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "route_schedules" ADD CONSTRAINT "route_schedules_min_passengers_check" CHECK ("route_schedules"."min_passengers" is null or ("route_schedules"."min_passengers" between 2 and "route_schedules"."seats" and "route_schedules"."headway_minutes" is null));