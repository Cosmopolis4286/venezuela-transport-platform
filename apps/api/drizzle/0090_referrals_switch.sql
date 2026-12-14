ALTER TYPE "public"."change_entity" ADD VALUE 'referral_program';--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "referrals_enabled" boolean DEFAULT false NOT NULL;