ALTER TYPE "public"."organization_type" ADD VALUE 'tourism_operator';--> statement-breakpoint
ALTER TABLE "settlement_entries" DROP CONSTRAINT "settlement_entries_subject_check";--> statement-breakpoint
ALTER TABLE "settlement_entries" ADD COLUMN "tourism_booking_id" uuid;--> statement-breakpoint
ALTER TABLE "tourism_items" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "settlement_entries" ADD CONSTRAINT "settlement_entries_tourism_booking_id_tourism_bookings_id_fk" FOREIGN KEY ("tourism_booking_id") REFERENCES "public"."tourism_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_items" ADD CONSTRAINT "tourism_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_entries_tourism_kind_key" ON "settlement_entries" USING btree ("tourism_booking_id","kind");--> statement-breakpoint
CREATE INDEX "tourism_items_organization_idx" ON "tourism_items" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "settlement_entries" ADD CONSTRAINT "settlement_entries_subject_check" CHECK ((case when "settlement_entries"."booking_id" is null then 0 else 1 end) + (case when "settlement_entries"."taxi_ride_id" is null then 0 else 1 end) + (case when "settlement_entries"."tourism_booking_id" is null then 0 else 1 end) = 1);