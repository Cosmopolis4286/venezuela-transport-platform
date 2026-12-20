CREATE TABLE "trip_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"closed_by_user_id" uuid,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"manifest_passengers" integer NOT NULL,
	"boarded_passengers" integer NOT NULL,
	"expected_cash" jsonb NOT NULL,
	"declared_cash" jsonb NOT NULL,
	"discrepancies" jsonb NOT NULL,
	"status" text NOT NULL,
	"notes" text,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_closures_trip_key" UNIQUE("trip_id")
);
--> statement-breakpoint
ALTER TABLE "trip_closures" ADD CONSTRAINT "trip_closures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_closures" ADD CONSTRAINT "trip_closures_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_closures" ADD CONSTRAINT "trip_closures_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_closures" ADD CONSTRAINT "trip_closures_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_closures_organization_idx" ON "trip_closures" USING btree ("organization_id","closed_at");