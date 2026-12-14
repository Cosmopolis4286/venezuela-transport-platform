ALTER TYPE "public"."change_entity" ADD VALUE 'payment_method_rule';--> statement-breakpoint
CREATE TABLE "payment_method_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"method" "payment_method" NOT NULL,
	"enabled" boolean NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_method_rules_owner_method_key" UNIQUE NULLS NOT DISTINCT("organization_id","method")
);
--> statement-breakpoint
ALTER TABLE "payment_method_rules" ADD CONSTRAINT "payment_method_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_rules" ADD CONSTRAINT "payment_method_rules_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;