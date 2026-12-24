ALTER TABLE "tourism_reviews" ADD COLUMN "reply" text;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD COLUMN "replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD COLUMN "replied_by" uuid;--> statement-breakpoint
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_replied_by_users_id_fk" FOREIGN KEY ("replied_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;