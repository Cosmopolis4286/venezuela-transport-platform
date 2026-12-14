CREATE TYPE "public"."tourism_kind" AS ENUM('package', 'experience', 'place');--> statement-breakpoint
ALTER TYPE "public"."change_entity" ADD VALUE 'tourism_item';--> statement-breakpoint
ALTER TYPE "public"."change_entity" ADD VALUE 'destination_profile';--> statement-breakpoint
CREATE TABLE "destination_profiles" (
	"city" text PRIMARY KEY NOT NULL,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tourism_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"kind" "tourism_kind" NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"position" smallint DEFAULT 100 NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"price_from" numeric(12, 2),
	"duration_label" text,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tourism_items" ADD CONSTRAINT "tourism_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tourism_items_slug_idx" ON "tourism_items" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "tourism_items_list_idx" ON "tourism_items" USING btree ("published","kind","position");