CREATE TYPE "public"."goal_kind" AS ENUM('metric', 'milestone');--> statement-breakpoint
CREATE TYPE "public"."goal_metric" AS ENUM('commission', 'gross_sales', 'paid_bookings', 'new_users', 'active_organizations', 'taxi_rides_completed');--> statement-breakpoint
CREATE TYPE "public"."goal_period" AS ENUM('month', 'quarter');--> statement-breakpoint
CREATE TYPE "public"."milestone_status" AS ENUM('pending', 'in_progress', 'done');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'goals_weekly' BEFORE 'connection_at_risk';--> statement-breakpoint
CREATE TABLE "goal_digests" (
	"week_start" date PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "goal_kind" NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"metric" "goal_metric",
	"currency" "currency",
	"period" "goal_period",
	"target" numeric(14, 2),
	"status" "milestone_status",
	"due_on" date,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_shape_check" CHECK (("goals"."kind" = 'metric' and "goals"."metric" is not null and "goals"."period" is not null and "goals"."target" > 0 and "goals"."status" is null)
        or ("goals"."kind" = 'milestone' and "goals"."status" is not null and "goals"."metric" is null and "goals"."target" is null))
);
--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;