CREATE TYPE "public"."passenger_kind" AS ENUM('person', 'empty');--> statement-breakpoint
ALTER TABLE "route_schedules" ADD COLUMN "allow_empty_seats" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "route_schedules" ADD COLUMN "empty_seats_percent" smallint;--> statement-breakpoint
ALTER TABLE "booking_passengers" ADD COLUMN "kind" "passenger_kind" DEFAULT 'person' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "empty_seats" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "empty_seats_percent" smallint DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "route_schedules" ADD CONSTRAINT "route_schedules_empty_seats_check" CHECK ((not "route_schedules"."allow_empty_seats" or ("route_schedules"."seats" <= 8 and "route_schedules"."headway_minutes" is null)) and ("route_schedules"."empty_seats_percent" is null or "route_schedules"."empty_seats_percent" between 50 and 100));