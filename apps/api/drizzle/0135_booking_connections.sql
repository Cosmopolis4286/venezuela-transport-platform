ALTER TYPE "public"."notification_kind" ADD VALUE 'connection_at_risk';--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "connects_from_booking_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "connection_notice_delay" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_connects_from_booking_id_bookings_id_fk" FOREIGN KEY ("connects_from_booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_connects_from_idx" ON "bookings" USING btree ("connects_from_booking_id");