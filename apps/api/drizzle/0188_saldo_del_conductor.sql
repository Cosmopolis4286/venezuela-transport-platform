CREATE TABLE "vehicle_balance_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"through_day" date NOT NULL,
	"note" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbox_notices" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."notification_kind";--> statement-breakpoint
CREATE TYPE "public"."notification_kind" AS ENUM('payment_confirmed', 'booking_cancelled', 'refund_sent', 'trip_reminder', 'trip_filled', 'trip_delayed', 'trip_assigned', 'taxi_accepted', 'taxi_requested', 'organization_reviewed', 'application_reviewed', 'application_decided', 'invitation_received', 'payment_rejected', 'departure_cancelled', 'trip_pack_activated', 'trip_pack_expiring', 'document_expiring', 'document_renewal_reviewed', 'safety_alert', 'ride_checkin', 'driver_quality', 'commission_changed', 'setting_scheduled', 'payout_sent', 'debt_payment', 'driver_at_stop', 'booking_moved', 'service_suspended', 'service_resumed', 'departure_available', 'maintenance_due', 'taxi_driver_released', 'taxi_no_show', 'taxi_expired', 'taxi_no_driver', 'taxi_driver_announced', 'taxi_picked_up', 'taxi_cancelled', 'trip_departed', 'trip_arrived', 'taxi_completed', 'terminal_link_changed', 'referral_reward', 'road_report_verified', 'vehicle_unavailable', 'profitability_weekly', 'expense_duplicate', 'goals_weekly', 'driver_level_changed', 'advance_requested', 'advance_update', 'stop_proposal_decided', 'connection_at_risk', 'problem_report_answered', 'departure_released', 'support_replied', 'help_news', 'tourism_confirmed', 'tourism_cancelled', 'tourism_review_reply');--> statement-breakpoint
ALTER TABLE "inbox_notices" ALTER COLUMN "kind" SET DATA TYPE "public"."notification_kind" USING "kind"::"public"."notification_kind";--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "kind" SET DATA TYPE "public"."notification_kind" USING "kind"::"public"."notification_kind";--> statement-breakpoint
ALTER TABLE "vehicle_balance_settlements" ADD CONSTRAINT "vehicle_balance_settlements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_balance_settlements" ADD CONSTRAINT "vehicle_balance_settlements_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_balance_settlements" ADD CONSTRAINT "vehicle_balance_settlements_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_balance_settlements_vehicle_idx" ON "vehicle_balance_settlements" USING btree ("vehicle_id","through_day");