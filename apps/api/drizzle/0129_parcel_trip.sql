ALTER TABLE "parcels" ADD COLUMN "trip_id" uuid;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parcels_trip_status_idx" ON "parcels" USING btree ("trip_id","status");
