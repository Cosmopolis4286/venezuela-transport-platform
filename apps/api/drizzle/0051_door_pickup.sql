ALTER TABLE "routes" ADD COLUMN "door_pickup_surcharge" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "pickup_reference" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "pickup_latitude" double precision;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "pickup_longitude" double precision;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "pickup_surcharge" numeric(12, 2);