CREATE TYPE "public"."change_entity" AS ENUM('exchange_rate', 'platform_exchange_rate', 'payment_account', 'official_fare', 'bcv_rate', 'zone');--> statement-breakpoint
CREATE TABLE "change_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity" "change_entity" NOT NULL,
	"key" text NOT NULL,
	"label" text,
	"organization_id" uuid,
	"from_value" text,
	"to_value" text,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "change_history" ADD CONSTRAINT "change_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_history" ADD CONSTRAINT "change_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_history_entity_idx" ON "change_history" USING btree ("entity","created_at");--> statement-breakpoint
CREATE INDEX "change_history_org_idx" ON "change_history" USING btree ("organization_id","created_at");