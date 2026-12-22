CREATE TABLE "driver_own_rides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" "currency" NOT NULL,
	"passengers" smallint DEFAULT 1 NOT NULL,
	"payment_method" text NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text,
	"ves_per_usd" numeric(18, 6),
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_own_rides_amount_check" CHECK ("driver_own_rides"."amount" > 0),
	CONSTRAINT "driver_own_rides_passengers_check" CHECK ("driver_own_rides"."passengers" between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "driver_own_rides" ADD CONSTRAINT "driver_own_rides_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "driver_own_rides_client_key" ON "driver_own_rides" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "driver_own_rides_user_date_idx" ON "driver_own_rides" USING btree ("user_id","occurred_on");--> statement-breakpoint
-- The ride is valued with the BCV rate of the day it happened (ADR-194, 198).
CREATE FUNCTION "fill_own_ride_rate"() RETURNS trigger AS $$
BEGIN
  IF NEW."ves_per_usd" IS NULL THEN
    NEW."ves_per_usd" := "bcv_rate_on"(NEW."occurred_on");
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "driver_own_rides_fill_rate" BEFORE INSERT ON "driver_own_rides"
  FOR EACH ROW EXECUTE FUNCTION "fill_own_ride_rate"();
