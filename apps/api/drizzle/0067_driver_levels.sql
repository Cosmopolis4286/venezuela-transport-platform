CREATE TABLE "driver_level_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"from_name" text,
	"to_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "driver_level_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"punctual_payments" boolean DEFAULT true NOT NULL,
	"payment_grace_days" smallint DEFAULT 2 NOT NULL,
	"financing_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "driver_level_status" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"level_id" uuid,
	"since" timestamp with time zone DEFAULT now() NOT NULL,
	"trips" integer DEFAULT 0 NOT NULL,
	"months" integer DEFAULT 0 NOT NULL,
	"rating_average" numeric(3, 2),
	"rating_count" integer DEFAULT 0 NOT NULL,
	"debt_since" timestamp with time zone,
	"evaluated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "driver_levels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"min_trips" integer DEFAULT 0 NOT NULL,
	"min_months" integer DEFAULT 0 NOT NULL,
	"min_rating" numeric(3, 2),
	"min_rated_trips" integer DEFAULT 0 NOT NULL,
	"benefits" text,
	"financing" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "driver_level_changes" ADD CONSTRAINT "driver_level_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_level_status" ADD CONSTRAINT "driver_level_status_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_level_status" ADD CONSTRAINT "driver_level_status_level_id_driver_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."driver_levels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_level_changes_user_idx" ON "driver_level_changes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "driver_levels_position_idx" ON "driver_levels" USING btree ("position");