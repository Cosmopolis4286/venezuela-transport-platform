CREATE TABLE "route_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"route_id" uuid NOT NULL,
	"schedule_id" uuid,
	"service_date" date NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "route_closures_day_key" UNIQUE NULLS NOT DISTINCT("route_id","schedule_id","service_date")
);
--> statement-breakpoint
ALTER TABLE "route_closures" ADD CONSTRAINT "route_closures_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_closures" ADD CONSTRAINT "route_closures_schedule_id_route_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."route_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_closures" ADD CONSTRAINT "route_closures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "route_closures_route_date_idx" ON "route_closures" USING btree ("route_id","service_date");