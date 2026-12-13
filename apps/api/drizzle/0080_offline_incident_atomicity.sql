CREATE TABLE "offline_incident_reports" (
	"actor_user_id" uuid NOT NULL,
	"passenger_id" uuid NOT NULL,
	"assigned_driver_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offline_incident_reports_pk" PRIMARY KEY("actor_user_id","passenger_id","assigned_driver_user_id")
);
--> statement-breakpoint
CREATE TABLE "offline_incident_reviews" (
	"incident_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "offline_incident_reviews" ADD CONSTRAINT "offline_incident_reviews_incident_id_audit_events_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."audit_events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offline_incident_reports_created_idx" ON "offline_incident_reports" USING btree ("created_at");--> statement-breakpoint
-- Keep what was already recorded: one report per driver, ticket and assignment, and the first
-- decision of each incident stays final.
INSERT INTO "offline_incident_reports" ("actor_user_id", "passenger_id", "assigned_driver_user_id", "created_at")
SELECT "actor_user_id", ("metadata"->>'passengerId')::uuid, ("metadata"->>'assignedDriverUserId')::uuid, min("created_at")
FROM "audit_events"
WHERE "action" = 'ticket.offline_rejected_reassigned'
  AND "actor_user_id" IS NOT NULL
  AND "metadata"->>'passengerId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND "metadata"->>'assignedDriverUserId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
GROUP BY "actor_user_id", ("metadata"->>'passengerId')::uuid, ("metadata"->>'assignedDriverUserId')::uuid
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "offline_incident_reviews" ("incident_id", "created_at")
SELECT "target_id"::uuid, min("created_at")
FROM "audit_events"
WHERE "action" = 'ticket.offline_reassignment_reviewed'
  AND "target_id" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND EXISTS (SELECT 1 FROM "audit_events" r WHERE r."id" = "audit_events"."target_id"::uuid)
GROUP BY "target_id"
ON CONFLICT DO NOTHING;
