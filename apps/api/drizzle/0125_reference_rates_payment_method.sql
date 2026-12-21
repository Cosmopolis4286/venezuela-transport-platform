ALTER TABLE "settlement_entries" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "settlement_entries" ADD COLUMN "ves_per_usd" numeric(18, 6);--> statement-breakpoint
ALTER TABLE "cash_sales" ADD COLUMN "ves_per_usd" numeric(18, 6);--> statement-breakpoint
-- The BCV rate in force on a day: the latest one on or before it (ADR-194).
CREATE FUNCTION "bcv_rate_on"(day date) RETURNS numeric AS $$
  SELECT "units_per_usd" FROM "bcv_rates" WHERE "date" <= day ORDER BY "date" DESC LIMIT 1
$$ LANGUAGE sql STABLE;--> statement-breakpoint
-- A sale is valued when it is written, whichever code path writes it; a refund passes its sale's.
CREATE FUNCTION "fill_ves_per_usd"() RETURNS trigger AS $$
BEGIN
  IF NEW."ves_per_usd" IS NULL THEN
    NEW."ves_per_usd" := "bcv_rate_on"((now() AT TIME ZONE 'America/Caracas')::date);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "settlement_entries_fill_rate" BEFORE INSERT ON "settlement_entries"
  FOR EACH ROW EXECUTE FUNCTION "fill_ves_per_usd"();--> statement-breakpoint
CREATE TRIGGER "cash_sales_fill_rate" BEFORE INSERT ON "cash_sales"
  FOR EACH ROW EXECUTE FUNCTION "fill_ves_per_usd"();--> statement-breakpoint
-- History: value each entry at the rate of the day it was written, and recover how it was paid.
UPDATE "settlement_entries" SET "ves_per_usd" = "bcv_rate_on"(("created_at" AT TIME ZONE 'America/Caracas')::date) WHERE "ves_per_usd" IS NULL;--> statement-breakpoint
UPDATE "cash_sales" SET "ves_per_usd" = "bcv_rate_on"(("created_at" AT TIME ZONE 'America/Caracas')::date) WHERE "ves_per_usd" IS NULL;--> statement-breakpoint
UPDATE "settlement_entries" e SET "payment_method" = coalesce(
  (SELECT p."method"::text FROM "payments" p WHERE p."booking_id" = e."booking_id" AND p."confirmed_at" IS NOT NULL ORDER BY p."confirmed_at" DESC LIMIT 1),
  CASE
    WHEN EXISTS (SELECT 1 FROM "bookings" b WHERE b."id" = e."booking_id" AND b."trip_pack_id" IS NOT NULL) THEN 'trip_pack'
    WHEN e."collected_by" = 'operator' THEN 'cash'
  END
) WHERE e."booking_id" IS NOT NULL AND e."payment_method" IS NULL;
