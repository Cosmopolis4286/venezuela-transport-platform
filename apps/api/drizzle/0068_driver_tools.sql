CREATE TYPE "public"."expense_kind" AS ENUM('fuel', 'parts', 'maintenance', 'food', 'other');--> statement-breakpoint
CREATE TYPE "public"."maintenance_kind" AS ENUM('oil', 'tires', 'brakes', 'battery', 'service', 'other');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'maintenance_due';--> statement-breakpoint
CREATE TABLE "driver_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "expense_kind" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" "currency" NOT NULL,
	"spent_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_expenses_amount_check" CHECK ("driver_expenses"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "driver_odometers" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"km" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "maintenance_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "maintenance_kind" NOT NULL,
	"name" text NOT NULL,
	"every_days" integer,
	"every_km" integer,
	"last_done_on" date NOT NULL,
	"last_done_km" integer,
	"notice_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "maintenance_items_interval_check" CHECK ("maintenance_items"."every_days" > 0 or "maintenance_items"."every_km" > 0)
);
--> statement-breakpoint
ALTER TABLE "driver_expenses" ADD CONSTRAINT "driver_expenses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_odometers" ADD CONSTRAINT "driver_odometers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_items" ADD CONSTRAINT "maintenance_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_expenses_user_date_idx" ON "driver_expenses" USING btree ("user_id","spent_on");--> statement-breakpoint
CREATE INDEX "maintenance_items_user_idx" ON "maintenance_items" USING btree ("user_id");