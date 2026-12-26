ALTER TYPE "public"."notification_kind" ADD VALUE 'expense_duplicate' BEFORE 'connection_at_risk';--> statement-breakpoint
CREATE TABLE "expense_duplicate_digests" (
	"organization_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_duplicate_digests_organization_id_week_start_pk" PRIMARY KEY("organization_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "vehicle_expenses" ADD COLUMN "cover_note" text;--> statement-breakpoint
ALTER TABLE "vehicle_expenses" ADD COLUMN "cover_auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_expenses" ADD COLUMN "duplicate_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expense_duplicate_digests" ADD CONSTRAINT "expense_duplicate_digests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;