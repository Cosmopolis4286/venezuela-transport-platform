ALTER TYPE "public"."notification_kind" ADD VALUE 'taxi_driver_announced' BEFORE 'taxi_picked_up';--> statement-breakpoint
CREATE TABLE "driver_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_user_id" uuid NOT NULL,
	"from_stop_id" uuid NOT NULL,
	"to_stop_id" uuid NOT NULL,
	"mode" "transport_mode" NOT NULL,
	"departs_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_announcements_stops_check" CHECK ("driver_announcements"."from_stop_id" <> "driver_announcements"."to_stop_id")
);
--> statement-breakpoint
ALTER TABLE "driver_announcements" ADD CONSTRAINT "driver_announcements_driver_user_id_users_id_fk" FOREIGN KEY ("driver_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_announcements" ADD CONSTRAINT "driver_announcements_from_stop_id_stops_id_fk" FOREIGN KEY ("from_stop_id") REFERENCES "public"."stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_announcements" ADD CONSTRAINT "driver_announcements_to_stop_id_stops_id_fk" FOREIGN KEY ("to_stop_id") REFERENCES "public"."stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_announcements_driver_idx" ON "driver_announcements" USING btree ("driver_user_id","departs_at");--> statement-breakpoint
CREATE INDEX "driver_announcements_stretch_idx" ON "driver_announcements" USING btree ("from_stop_id","to_stop_id","departs_at");