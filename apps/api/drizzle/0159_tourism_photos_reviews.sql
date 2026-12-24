ALTER TYPE "public"."notification_kind" ADD VALUE 'tourism_cancelled';--> statement-breakpoint
CREATE TABLE "tourism_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tourism_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tourism_reviews_rating_check" CHECK ("tourism_reviews"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "tourism_photos" ADD CONSTRAINT "tourism_photos_item_id_tourism_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."tourism_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_photos" ADD CONSTRAINT "tourism_photos_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_booking_id_tourism_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."tourism_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_item_id_tourism_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."tourism_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tourism_photos_item_idx" ON "tourism_photos" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tourism_reviews_booking_idx" ON "tourism_reviews" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "tourism_reviews_item_idx" ON "tourism_reviews" USING btree ("item_id","hidden","created_at");