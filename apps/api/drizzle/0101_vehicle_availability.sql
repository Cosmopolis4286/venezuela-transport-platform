CREATE TYPE "public"."vehicle_availability" AS ENUM('available', 'breakdown', 'maintenance');--> statement-breakpoint
CREATE TABLE "vehicle_availability_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"availability" "vehicle_availability" NOT NULL,
	"note" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "availability" "vehicle_availability" DEFAULT 'available' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "availability_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "availability_note" text;--> statement-breakpoint
ALTER TABLE "vehicle_availability_log" ADD CONSTRAINT "vehicle_availability_log_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_availability_log" ADD CONSTRAINT "vehicle_availability_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_availability_log_vehicle_idx" ON "vehicle_availability_log" USING btree ("vehicle_id","created_at");