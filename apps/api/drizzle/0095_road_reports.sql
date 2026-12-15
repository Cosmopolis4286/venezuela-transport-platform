CREATE TABLE "road_report_confirmations" (
	"report_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "road_report_confirmations_report_id_user_id_pk" PRIMARY KEY("report_id","user_id"),
	CONSTRAINT "road_report_confirmations_kind_check" CHECK ("road_report_confirmations"."kind" in ('still_there', 'cleared'))
);
--> statement-breakpoint
CREATE TABLE "road_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"place" text NOT NULL,
	"note" text,
	"route_id" uuid,
	"latitude" double precision,
	"longitude" double precision,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"moderated_by_user_id" uuid,
	"moderated_at" timestamp with time zone,
	"moderation_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "road_reports_status_check" CHECK ("road_reports"."status" in ('pending', 'verified', 'resolved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "road_report_confirmations" ADD CONSTRAINT "road_report_confirmations_report_id_road_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."road_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "road_report_confirmations" ADD CONSTRAINT "road_report_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "road_reports" ADD CONSTRAINT "road_reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "road_reports" ADD CONSTRAINT "road_reports_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "road_reports" ADD CONSTRAINT "road_reports_moderated_by_user_id_users_id_fk" FOREIGN KEY ("moderated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "road_reports_status_expires_idx" ON "road_reports" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "road_reports_reporter_idx" ON "road_reports" USING btree ("reporter_user_id","created_at");--> statement-breakpoint
CREATE INDEX "road_reports_route_idx" ON "road_reports" USING btree ("route_id");