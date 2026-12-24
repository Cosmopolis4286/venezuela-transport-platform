ALTER TYPE "public"."notification_kind" ADD VALUE 'help_news';--> statement-breakpoint
ALTER TABLE "help_entries" ADD COLUMN "publish_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "help_entries" ADD COLUMN "notify" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "help_entries" ADD COLUMN "notified_at" timestamp with time zone;