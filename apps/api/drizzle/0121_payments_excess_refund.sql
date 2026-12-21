ALTER TABLE "payments" ADD COLUMN "excess_refunded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "excess_refund_reference" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "excess_refunded_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_excess_refunded_by_user_id_users_id_fk" FOREIGN KEY ("excess_refunded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;