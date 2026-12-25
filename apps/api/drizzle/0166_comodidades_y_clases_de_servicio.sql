ALTER TYPE "public"."service_class" ADD VALUE 'comfort' BEFORE 'executive';--> statement-breakpoint
ALTER TYPE "public"."service_class" ADD VALUE 'premium' BEFORE 'sleeper';--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "amenities" text[] DEFAULT '{}' NOT NULL;