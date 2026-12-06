ALTER TABLE "organizations" ADD COLUMN "availability_map" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD COLUMN "prev_latitude" double precision;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD COLUMN "prev_longitude" double precision;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD COLUMN "prev_located_at" timestamp with time zone;