CREATE TABLE "line_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"taxi_ride_id" uuid,
	"booking_id" uuid,
	"rating" smallint NOT NULL,
	"comment" text,
	"hidden_at" timestamp with time zone,
	"hidden_by_user_id" uuid,
	"hide_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "line_reviews_rating_check" CHECK ("line_reviews"."rating" between 1 and 5),
	CONSTRAINT "line_reviews_one_source_check" CHECK (("line_reviews"."taxi_ride_id" is null) <> ("line_reviews"."booking_id" is null))
);
--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "passenger_rating" smallint;--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "passenger_rating_comment" text;--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD COLUMN "passenger_rated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "line_reviews" ADD CONSTRAINT "line_reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reviews" ADD CONSTRAINT "line_reviews_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reviews" ADD CONSTRAINT "line_reviews_taxi_ride_id_taxi_rides_id_fk" FOREIGN KEY ("taxi_ride_id") REFERENCES "public"."taxi_rides"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reviews" ADD CONSTRAINT "line_reviews_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reviews" ADD CONSTRAINT "line_reviews_hidden_by_user_id_users_id_fk" FOREIGN KEY ("hidden_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "line_reviews_taxi_ride_key" ON "line_reviews" USING btree ("taxi_ride_id") WHERE "line_reviews"."taxi_ride_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "line_reviews_booking_key" ON "line_reviews" USING btree ("booking_id") WHERE "line_reviews"."booking_id" is not null;--> statement-breakpoint
CREATE INDEX "line_reviews_organization_idx" ON "line_reviews" USING btree ("organization_id","created_at");--> statement-breakpoint
ALTER TABLE "taxi_rides" ADD CONSTRAINT "taxi_rides_passenger_rating_check" CHECK ("taxi_rides"."passenger_rating" is null or "taxi_rides"."passenger_rating" between 1 and 5);