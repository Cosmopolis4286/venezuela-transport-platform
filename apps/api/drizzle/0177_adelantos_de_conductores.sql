ALTER TYPE "public"."notification_kind" ADD VALUE 'advance_requested' BEFORE 'connection_at_risk';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'advance_update' BEFORE 'connection_at_risk';--> statement-breakpoint
CREATE TABLE "driver_advance_repayments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"advance_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"source" text NOT NULL,
	"payout_id" uuid,
	"report_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_advance_repayments_amount_check" CHECK ("driver_advance_repayments"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "driver_advance_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"advance_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"method" text NOT NULL,
	"reference" text NOT NULL,
	"status" text DEFAULT 'reported' NOT NULL,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_advance_reports_amount_check" CHECK ("driver_advance_reports"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "driver_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"repaid" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"level_name" text NOT NULL,
	"note" text,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"method" text,
	"reference" text,
	"sent_by" uuid,
	"sent_at" timestamp with time zone,
	"repaid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_advances_amount_check" CHECK ("driver_advances"."amount" > 0 and "driver_advances"."repaid" between 0 and "driver_advances"."amount")
);
--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "advance_deduction" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_level_settings" ADD COLUMN "advance_weekly_percent" smallint DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_levels" ADD COLUMN "advance_limit" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_advance_repayments" ADD CONSTRAINT "driver_advance_repayments_advance_id_driver_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."driver_advances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advance_repayments" ADD CONSTRAINT "driver_advance_repayments_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advance_reports" ADD CONSTRAINT "driver_advance_reports_advance_id_driver_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."driver_advances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advance_reports" ADD CONSTRAINT "driver_advance_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advance_reports" ADD CONSTRAINT "driver_advance_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advances" ADD CONSTRAINT "driver_advances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advances" ADD CONSTRAINT "driver_advances_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advances" ADD CONSTRAINT "driver_advances_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_advances" ADD CONSTRAINT "driver_advances_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_advance_repayments_advance_idx" ON "driver_advance_repayments" USING btree ("advance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "driver_advance_repayments_payout_key" ON "driver_advance_repayments" USING btree ("payout_id") WHERE "driver_advance_repayments"."payout_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "driver_advance_repayments_report_key" ON "driver_advance_repayments" USING btree ("report_id") WHERE "driver_advance_repayments"."report_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "driver_advance_reports_waiting_key" ON "driver_advance_reports" USING btree ("advance_id") WHERE "driver_advance_reports"."status" = 'reported';--> statement-breakpoint
CREATE UNIQUE INDEX "driver_advances_open_key" ON "driver_advances" USING btree ("user_id") WHERE "driver_advances"."status" in ('requested', 'approved', 'sent');--> statement-breakpoint
CREATE INDEX "driver_advances_status_idx" ON "driver_advances" USING btree ("status","created_at");