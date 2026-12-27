ALTER TYPE "public"."notification_kind" ADD VALUE 'stop_proposal_decided' BEFORE 'connection_at_risk';--> statement-breakpoint
CREATE TABLE "stop_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposed_by" uuid NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"address" text,
	"location" geometry(point) NOT NULL,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"stop_id" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stop_proposals" ADD CONSTRAINT "stop_proposals_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_proposals" ADD CONSTRAINT "stop_proposals_stop_id_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."stops"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_proposals" ADD CONSTRAINT "stop_proposals_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stop_proposals_status_idx" ON "stop_proposals" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "stop_proposals_user_idx" ON "stop_proposals" USING btree ("proposed_by","status");--> statement-breakpoint
CREATE INDEX "stop_proposals_location_idx" ON "stop_proposals" USING gist ("location");