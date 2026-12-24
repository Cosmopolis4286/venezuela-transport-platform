CREATE TYPE "public"."tourism_booking_status" AS ENUM('pending_payment', 'confirmed', 'cancelled', 'expired');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'tourism_confirmed';--> statement-breakpoint
CREATE TABLE "tourism_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"user_id" uuid NOT NULL,
	"departure_id" uuid NOT NULL,
	"seats" smallint NOT NULL,
	"unit_price" numeric(12, 2) NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"contact_name" text NOT NULL,
	"contact_phone" text NOT NULL,
	"status" "tourism_booking_status" DEFAULT 'pending_payment' NOT NULL,
	"payment_due_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_subject_check";--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "tourism_booking_id" uuid;--> statement-breakpoint
ALTER TABLE "tourism_bookings" ADD CONSTRAINT "tourism_bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tourism_bookings" ADD CONSTRAINT "tourism_bookings_departure_id_tourism_departures_id_fk" FOREIGN KEY ("departure_id") REFERENCES "public"."tourism_departures"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tourism_bookings_code_idx" ON "tourism_bookings" USING btree ("code");--> statement-breakpoint
CREATE INDEX "tourism_bookings_user_idx" ON "tourism_bookings" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "tourism_bookings_departure_idx" ON "tourism_bookings" USING btree ("departure_id","status");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tourism_booking_id_tourism_bookings_id_fk" FOREIGN KEY ("tourism_booking_id") REFERENCES "public"."tourism_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_tourism_booking_pending_key" ON "payments" USING btree ("tourism_booking_id") WHERE "payments"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "payments_tourism_booking_idx" ON "payments" USING btree ("tourism_booking_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_subject_check" CHECK (("payments"."booking_id" is not null)::int + ("payments"."trip_pack_id" is not null)::int + ("payments"."tourism_booking_id" is not null)::int = 1);