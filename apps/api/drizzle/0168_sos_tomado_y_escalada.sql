ALTER TABLE "safety_incidents" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "safety_incidents" ADD COLUMN "claimed_by" uuid;--> statement-breakpoint
ALTER TABLE "safety_incidents" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "safety_incidents" ADD COLUMN "escalations" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "safety_incidents" ADD CONSTRAINT "safety_incidents_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "safety_incidents_unclaimed_idx" ON "safety_incidents" USING btree ("created_at") WHERE "safety_incidents"."resolved_at" is null and "safety_incidents"."claimed_at" is null;