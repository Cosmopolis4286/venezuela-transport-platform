ALTER TABLE "payouts" ADD COLUMN "approvals_needed" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "approved_by" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "void_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "void_requested_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "void_request_reason" text;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "void_approvals_needed" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "void_approved_by" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payout_approval_usd" numeric(12, 2) DEFAULT '100.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payout_approval_ves" numeric(14, 2) DEFAULT '4000.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payout_approvals_required" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_void_requested_by_user_id_users_id_fk" FOREIGN KEY ("void_requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;