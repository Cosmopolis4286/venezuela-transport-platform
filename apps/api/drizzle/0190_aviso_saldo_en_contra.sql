ALTER TYPE "public"."notification_kind" ADD VALUE 'driver_balance_owed' BEFORE 'goals_weekly';--> statement-breakpoint
CREATE TABLE "driver_balance_digests" (
	"organization_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_balance_digests_organization_id_week_start_pk" PRIMARY KEY("organization_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "driver_balance_digests" ADD CONSTRAINT "driver_balance_digests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;