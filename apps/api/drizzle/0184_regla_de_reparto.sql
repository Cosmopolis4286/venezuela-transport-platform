CREATE TYPE "public"."split_mode" AS ENUM('percent', 'quota');--> statement-breakpoint
CREATE TABLE "vehicle_split_rules" (
	"vehicle_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"mode" "split_mode" NOT NULL,
	"owner_percent" numeric(5, 2),
	"quota_amount" numeric(12, 2),
	"quota_currency" "currency",
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_split_rules_shape" CHECK (("vehicle_split_rules"."mode" = 'percent' AND "vehicle_split_rules"."owner_percent" BETWEEN 0 AND 100 AND "vehicle_split_rules"."quota_amount" IS NULL AND "vehicle_split_rules"."quota_currency" IS NULL)
        OR ("vehicle_split_rules"."mode" = 'quota' AND "vehicle_split_rules"."quota_amount" > 0 AND "vehicle_split_rules"."quota_currency" IS NOT NULL AND "vehicle_split_rules"."owner_percent" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "vehicle_split_rules" ADD CONSTRAINT "vehicle_split_rules_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_split_rules" ADD CONSTRAINT "vehicle_split_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_split_rules" ADD CONSTRAINT "vehicle_split_rules_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;