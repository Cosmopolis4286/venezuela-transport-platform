CREATE TYPE "public"."tourism_departure_status" AS ENUM('open', 'cancelled');--> statement-breakpoint
CREATE TABLE "tourism_departures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"capacity" smallint NOT NULL,
	"price" numeric(12, 2),
	"status" "tourism_departure_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tourism_departures" ADD CONSTRAINT "tourism_departures_item_id_tourism_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."tourism_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tourism_departures_item_start_idx" ON "tourism_departures" USING btree ("item_id","starts_at");--> statement-breakpoint
CREATE INDEX "tourism_departures_start_idx" ON "tourism_departures" USING btree ("status","starts_at");