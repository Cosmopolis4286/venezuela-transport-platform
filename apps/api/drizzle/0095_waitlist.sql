ALTER TYPE "public"."notification_kind" ADD VALUE 'service_resumed' BEFORE 'maintenance_due';--> statement-breakpoint
CREATE TABLE "route_waitlist" (
	"user_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone,
	CONSTRAINT "route_waitlist_user_id_route_id_pk" PRIMARY KEY("user_id","route_id")
);
--> statement-breakpoint
ALTER TABLE "route_waitlist" ADD CONSTRAINT "route_waitlist_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_waitlist" ADD CONSTRAINT "route_waitlist_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "route_waitlist_route_idx" ON "route_waitlist" USING btree ("route_id");