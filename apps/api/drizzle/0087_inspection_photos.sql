CREATE TABLE "vehicle_inspection_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inspection_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "change_history" ALTER COLUMN "entity" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."change_entity";--> statement-breakpoint
CREATE TYPE "public"."change_entity" AS ENUM('exchange_rate', 'platform_exchange_rate', 'payment_account', 'official_fare', 'bcv_rate', 'zone');--> statement-breakpoint
ALTER TABLE "change_history" ALTER COLUMN "entity" SET DATA TYPE "public"."change_entity" USING "entity"::"public"."change_entity";--> statement-breakpoint
ALTER TABLE "vehicle_inspection_photos" ADD CONSTRAINT "vehicle_inspection_photos_inspection_id_vehicle_inspections_id_fk" FOREIGN KEY ("inspection_id") REFERENCES "public"."vehicle_inspections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_inspection_photos" ADD CONSTRAINT "vehicle_inspection_photos_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_inspection_photos_inspection_idx" ON "vehicle_inspection_photos" USING btree ("inspection_id","created_at");