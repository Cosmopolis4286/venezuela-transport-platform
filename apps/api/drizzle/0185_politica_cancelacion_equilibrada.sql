ALTER TABLE "platform_settings" ALTER COLUMN "ride_free_cancel_minutes" SET DEFAULT 5;--> statement-breakpoint
-- ADR-328: the platform's defaults move only where nobody changed them from the old ones.
UPDATE "platform_settings" SET "refund_tiers" = '[{"hoursBefore":24,"percent":100},{"hoursBefore":6,"percent":75},{"hoursBefore":2,"percent":50}]'::jsonb WHERE "refund_tiers" = '[{"hoursBefore":48,"percent":100},{"hoursBefore":2,"percent":50}]'::jsonb;--> statement-breakpoint
UPDATE "platform_settings" SET "ride_free_cancel_minutes" = 5 WHERE "ride_free_cancel_minutes" = 3;
