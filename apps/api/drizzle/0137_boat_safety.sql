ALTER TYPE "public"."vehicle_document_kind" ADD VALUE 'boat_registration';--> statement-breakpoint
ALTER TYPE "public"."vehicle_document_kind" ADD VALUE 'boat_navigability';--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "passenger_capacity" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "life_jackets" integer;