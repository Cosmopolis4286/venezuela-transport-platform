CREATE TABLE "trip_positions" (
	"trip_id" uuid PRIMARY KEY NOT NULL,
	"sharing" boolean,
	"latitude" double precision,
	"longitude" double precision,
	"located_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "live_map" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "live_sharing" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD CONSTRAINT "trip_positions_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_live_map_check" CHECK ("routes"."live_map" in ('off', 'public', 'ticket_holders'));--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_live_sharing_check" CHECK ("routes"."live_sharing" in ('auto', 'driver'));