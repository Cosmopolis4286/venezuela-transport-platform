ALTER TYPE "public"."transport_mode" ADD VALUE 'boat';--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "river_transport_enabled" boolean DEFAULT false NOT NULL;