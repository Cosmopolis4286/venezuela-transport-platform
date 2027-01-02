CREATE TABLE "booking_follow_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"token" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_follow_links" ADD CONSTRAINT "booking_follow_links_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_follow_links_booking_key" ON "booking_follow_links" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_follow_links_token_key" ON "booking_follow_links" USING btree ("token");