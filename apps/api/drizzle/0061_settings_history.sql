CREATE TYPE "public"."setting_key" AS ENUM('commission_rate', 'refund_tiers', 'suburban_refund_tiers', 'ride_cancellation', 'independent_commission', 'payment_collection', 'accepts_trip_packs');--> statement-breakpoint
CREATE TABLE "settings_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"key" "setting_key" NOT NULL,
	"from_value" text,
	"to_value" text,
	"reason" text,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings_changes" ADD CONSTRAINT "settings_changes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_changes" ADD CONSTRAINT "settings_changes_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settings_changes_created_idx" ON "settings_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "settings_changes_org_idx" ON "settings_changes" USING btree ("organization_id","created_at");
--> statement-breakpoint
-- Baseline: the values in force when the history starts, so every later change has a "from".
INSERT INTO "settings_changes" ("key", "to_value", "reason", "effective_from", "changed_by_user_id", "created_at")
SELECT k.key::setting_key, k.value, 'Valor inicial al activar el historial', p.updated_at, p.updated_by_user_id, p.updated_at
FROM "platform_settings" p
CROSS JOIN LATERAL (VALUES
  ('commission_rate', to_jsonb(p.commission_rate::text)::text),
  ('refund_tiers', p.refund_tiers::text),
  ('suburban_refund_tiers', p.suburban_refund_tiers::text),
  ('ride_cancellation', jsonb_build_object('freeMinutes', p.ride_free_cancel_minutes, 'feePercent', p.ride_cancel_fee_percent)::text),
  ('independent_commission', to_jsonb(p.independent_commission_rate::text)::text)
) AS k(key, value)
WHERE p.id = 1;--> statement-breakpoint
INSERT INTO "settings_changes" ("organization_id", "key", "to_value", "reason", "effective_from", "changed_by_user_id", "created_at")
SELECT o.organization_id, k.key::setting_key, k.value, 'Valor inicial al activar el historial', o.updated_at, o.updated_by_user_id, o.updated_at
FROM "organization_policies" o
CROSS JOIN LATERAL (VALUES
  ('commission_rate', to_jsonb(o.commission_rate::text)::text),
  ('refund_tiers', o.refund_tiers::text),
  ('payment_collection', to_jsonb(o.payment_collection::text)::text),
  ('accepts_trip_packs', CASE WHEN o.accepts_trip_packs THEN 'true' ELSE NULL END)
) AS k(key, value)
WHERE k.value IS NOT NULL;
