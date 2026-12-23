ALTER TABLE "trips"
  ADD COLUMN "confirmed_at" timestamp with time zone,
  ADD COLUMN "confirmed_by_user_id" uuid;

ALTER TABLE "trips"
  ADD CONSTRAINT "trips_confirmed_by_user_id_users_id_fk"
  FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;
