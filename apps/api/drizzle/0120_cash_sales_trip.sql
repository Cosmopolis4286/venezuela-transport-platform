ALTER TABLE "cash_sales" ADD COLUMN "trip_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_sales" ADD CONSTRAINT "cash_sales_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_sales_trip_idx" ON "cash_sales" USING btree ("trip_id");