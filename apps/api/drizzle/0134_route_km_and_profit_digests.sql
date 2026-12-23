ALTER TYPE "public"."notification_kind" ADD VALUE 'profitability_weekly';--> statement-breakpoint
CREATE TABLE "profitability_digests" (
	"organization_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profitability_digests_organization_id_week_start_pk" PRIMARY KEY("organization_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "distance_km" numeric(7, 1);--> statement-breakpoint
ALTER TABLE "profitability_digests" ADD CONSTRAINT "profitability_digests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_distance_km_check" CHECK ("routes"."distance_km" is null or "routes"."distance_km" > 0);