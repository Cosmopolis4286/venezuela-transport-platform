CREATE TABLE "trip_deviations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"max_meters" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_deviations" ADD CONSTRAINT "trip_deviations_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_deviations_open_key" ON "trip_deviations" USING btree ("trip_id") WHERE "trip_deviations"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "trip_deviations_trip_idx" ON "trip_deviations" USING btree ("trip_id");