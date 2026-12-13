CREATE TABLE "vehicle_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"token" text NOT NULL,
	"status" "staff_credential_status" DEFAULT 'active' NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicle_codes" ADD CONSTRAINT "vehicle_codes_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_codes_token_key" ON "vehicle_codes" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_codes_active_key" ON "vehicle_codes" USING btree ("vehicle_id") WHERE "vehicle_codes"."status" = 'active';