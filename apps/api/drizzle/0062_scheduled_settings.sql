CREATE TABLE "scheduled_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"key" "setting_key" NOT NULL,
	"value" text,
	"reason" text,
	"effective_from" timestamp with time zone NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" uuid
);
--> statement-breakpoint
ALTER TABLE "scheduled_settings" ADD CONSTRAINT "scheduled_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_settings" ADD CONSTRAINT "scheduled_settings_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_settings" ADD CONSTRAINT "scheduled_settings_cancelled_by_user_id_users_id_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_settings_pending_idx" ON "scheduled_settings" USING btree ("effective_from") WHERE "scheduled_settings"."applied_at" is null and "scheduled_settings"."cancelled_at" is null;