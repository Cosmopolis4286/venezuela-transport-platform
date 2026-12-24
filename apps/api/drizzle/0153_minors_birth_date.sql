ALTER TABLE "booking_passengers" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "minor_authorization" boolean DEFAULT false NOT NULL;