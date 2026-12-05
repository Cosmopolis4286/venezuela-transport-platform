CREATE TABLE "official_fares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stop_a_id" uuid NOT NULL,
	"stop_b_id" uuid NOT NULL,
	"mode" "transport_mode" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"note" text,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "official_fares_stops_check" CHECK ("official_fares"."stop_a_id" < "official_fares"."stop_b_id"),
	CONSTRAINT "official_fares_amount_check" CHECK ("official_fares"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "official_fares" ADD CONSTRAINT "official_fares_stop_a_id_stops_id_fk" FOREIGN KEY ("stop_a_id") REFERENCES "public"."stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_fares" ADD CONSTRAINT "official_fares_stop_b_id_stops_id_fk" FOREIGN KEY ("stop_b_id") REFERENCES "public"."stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_fares" ADD CONSTRAINT "official_fares_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "official_fares_stretch_key" ON "official_fares" USING btree ("stop_a_id","stop_b_id","mode");