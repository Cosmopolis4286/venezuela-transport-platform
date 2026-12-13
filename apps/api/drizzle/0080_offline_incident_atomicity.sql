CREATE TABLE "offline_incident_reports" (
  "actor_user_id" uuid NOT NULL,
  "passenger_id" uuid NOT NULL,
  "assigned_driver_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "offline_incident_reports_pk" PRIMARY KEY("actor_user_id","passenger_id","assigned_driver_user_id")
);
--> statement-breakpoint
ALTER TABLE "offline_incident_reports" ADD CONSTRAINT "offline_incident_reports_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offline_incident_reports" ADD CONSTRAINT "offline_incident_reports_passenger_id_booking_passengers_id_fk" FOREIGN KEY ("passenger_id") REFERENCES "public"."booking_passengers"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offline_incident_reports" ADD CONSTRAINT "offline_incident_reports_assigned_driver_user_id_users_id_fk" FOREIGN KEY ("assigned_driver_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "offline_incident_reports_created_idx" ON "offline_incident_reports" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE "offline_incident_reviews" (
  "incident_id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "offline_incident_reviews" ADD CONSTRAINT "offline_incident_reviews_incident_id_audit_events_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."audit_events"("id") ON DELETE restrict ON UPDATE no action;