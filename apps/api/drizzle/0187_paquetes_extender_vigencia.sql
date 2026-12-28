ALTER TYPE "public"."notification_kind" ADD VALUE 'trip_pack_extended' BEFORE 'document_expiring';--> statement-breakpoint
ALTER TABLE "trip_packs" ADD COLUMN "extended_at" timestamp with time zone;