-- How the ledger's taxi and moto entries were paid (ADR-194): packs earn the fare, the cancellation
-- fee and the independent drivers' commission are cash collected by a driver.
UPDATE "settlement_entries" SET "payment_method" = 'trip_pack' WHERE "taxi_ride_id" IS NOT NULL AND "kind" = 'booking' AND "payment_method" IS NULL;--> statement-breakpoint
UPDATE "settlement_entries" SET "payment_method" = 'cash' WHERE "taxi_ride_id" IS NOT NULL AND "kind" IN ('ride_cancellation_fee', 'ride_commission') AND "payment_method" IS NULL;
