ALTER TYPE "public"."settlement_entry_kind" ADD VALUE 'ride_driver_penalty';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_driver_released';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_no_show';--> statement-breakpoint
CREATE TABLE "taxi_driver_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ride_id" uuid NOT NULL,
	"driver_user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"late" boolean NOT NULL,
	"fee_amount" numeric(12, 2),
	"fee_currency" "currency",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "taxi_driver_releases" ADD CONSTRAINT "taxi_driver_releases_ride_id_taxi_rides_id_fk" FOREIGN KEY ("ride_id") REFERENCES "public"."taxi_rides"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxi_driver_releases" ADD CONSTRAINT "taxi_driver_releases_driver_user_id_users_id_fk" FOREIGN KEY ("driver_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxi_driver_releases" ADD CONSTRAINT "taxi_driver_releases_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "taxi_driver_releases_driver_idx" ON "taxi_driver_releases" USING btree ("driver_user_id","created_at");