ALTER TABLE "users" ADD COLUMN "profile_photo_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_photo_content_type" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_photo_updated_at" timestamp with time zone;
