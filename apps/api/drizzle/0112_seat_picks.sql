CREATE TABLE "seat_picks" (
	"trip_id" uuid NOT NULL,
	"seat_number" text NOT NULL,
	"holder" text NOT NULL,
	"ip" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seat_picks_trip_id_seat_number_pk" PRIMARY KEY("trip_id","seat_number")
);
--> statement-breakpoint
ALTER TABLE "seat_picks" ADD CONSTRAINT "seat_picks_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seat_picks_holder_idx" ON "seat_picks" USING btree ("trip_id","holder");