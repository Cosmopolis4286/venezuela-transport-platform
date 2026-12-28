CREATE TYPE "public"."proposal_settlement_frequency" AS ENUM('weekly', 'biweekly');--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"vtp_name" text DEFAULT '' NOT NULL,
	"vtp_rif" text DEFAULT '' NOT NULL,
	"vtp_address" text DEFAULT '' NOT NULL,
	"company_name" text NOT NULL,
	"company_rif" text DEFAULT '' NOT NULL,
	"company_address" text DEFAULT '' NOT NULL,
	"representative_name" text DEFAULT '' NOT NULL,
	"representative_id" text DEFAULT '' NOT NULL,
	"routes" text DEFAULT '' NOT NULL,
	"start_date" date,
	"duration_days" integer DEFAULT 60 NOT NULL,
	"pilot_commission_percent" text DEFAULT '' NOT NULL,
	"after_commission_percent" text DEFAULT '' NOT NULL,
	"settlement_frequency" "proposal_settlement_frequency" DEFAULT 'weekly' NOT NULL,
	"support_channel" text DEFAULT '' NOT NULL,
	"support_hours" text DEFAULT '' NOT NULL,
	"notice_days" integer DEFAULT 7 NOT NULL,
	"refund_policy" text DEFAULT '' NOT NULL,
	"may_name_company" boolean DEFAULT false NOT NULL,
	"jurisdiction" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;