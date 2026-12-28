CREATE TABLE "vehicle_driver_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" "currency" NOT NULL,
	"given_on" date NOT NULL,
	"driver_name" text,
	"note" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_driver_advances_amount_check" CHECK ("vehicle_driver_advances"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "vehicle_driver_advances" ADD CONSTRAINT "vehicle_driver_advances_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_driver_advances" ADD CONSTRAINT "vehicle_driver_advances_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_driver_advances" ADD CONSTRAINT "vehicle_driver_advances_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_driver_advances_day_idx" ON "vehicle_driver_advances" USING btree ("organization_id","given_on");--> statement-breakpoint
CREATE INDEX "vehicle_driver_advances_vehicle_idx" ON "vehicle_driver_advances" USING btree ("vehicle_id","given_on");