CREATE TYPE "public"."brl_rate_source" AS ENUM('ptax', 'frankfurter');--> statement-breakpoint
CREATE TABLE "brl_rates" (
	"date" date PRIMARY KEY NOT NULL,
	"units_per_usd" numeric(18, 6) NOT NULL,
	"source" "brl_rate_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
