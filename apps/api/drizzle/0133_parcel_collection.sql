ALTER TABLE "parcels" ADD COLUMN "collected_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "parcels" ADD COLUMN "collected_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_collected_by_user_id_users_id_fk" FOREIGN KEY ("collected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
