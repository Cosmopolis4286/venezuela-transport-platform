ALTER TABLE "bookings" ADD COLUMN "pay_on_boarding" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cash_collected_at" timestamp with time zone;