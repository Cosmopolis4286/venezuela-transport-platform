DROP INDEX "booking_passengers_active_seat_key";--> statement-breakpoint
ALTER TABLE "booking_passengers" ADD COLUMN "from_sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_passengers" ADD COLUMN "to_sequence" integer DEFAULT 1000000 NOT NULL;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "booking_passengers" ADD CONSTRAINT "booking_passengers_active_seat_excl" EXCLUDE USING gist ("trip_id" WITH =, "seat_number" WITH =, int4range("from_sequence", "to_sequence") WITH &&) WHERE ("active");
