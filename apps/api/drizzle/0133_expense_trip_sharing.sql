ALTER TABLE "driver_expenses" ADD COLUMN "trip_id" uuid;--> statement-breakpoint
ALTER TABLE "driver_expenses" ADD COLUMN "shared_with_organization" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_expenses" ADD CONSTRAINT "driver_expenses_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_expenses_trip_idx" ON "driver_expenses" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "driver_expenses" ADD CONSTRAINT "driver_expenses_shared_trip_check" CHECK ("driver_expenses"."shared_with_organization" = false or "driver_expenses"."trip_id" is not null);