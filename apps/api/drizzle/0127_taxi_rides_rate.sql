ALTER TABLE "taxi_rides" ADD COLUMN "ves_per_usd" numeric(18, 6);--> statement-breakpoint
-- A ride is valued when it is completed (ADR-194), with the rate in force that day.
CREATE FUNCTION "fill_taxi_ride_rate"() RETURNS trigger AS $$
BEGIN
  IF NEW."completed_at" IS NOT NULL AND OLD."completed_at" IS NULL AND NEW."ves_per_usd" IS NULL THEN
    NEW."ves_per_usd" := "bcv_rate_on"((now() AT TIME ZONE 'America/Caracas')::date);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "taxi_rides_fill_rate" BEFORE UPDATE ON "taxi_rides"
  FOR EACH ROW EXECUTE FUNCTION "fill_taxi_ride_rate"();--> statement-breakpoint
UPDATE "taxi_rides" SET "ves_per_usd" = "bcv_rate_on"(("completed_at" AT TIME ZONE 'America/Caracas')::date) WHERE "completed_at" IS NOT NULL AND "ves_per_usd" IS NULL;
