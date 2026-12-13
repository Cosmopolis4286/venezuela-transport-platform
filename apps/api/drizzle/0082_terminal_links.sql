CREATE TYPE "public"."terminal_link_status" AS ENUM('pending', 'active', 'ended');--> statement-breakpoint
CREATE TABLE "terminal_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"terminal_organization_id" uuid NOT NULL,
	"line_organization_id" uuid NOT NULL,
	"status" "terminal_link_status" DEFAULT 'pending' NOT NULL,
	"requested_by_user_id" uuid,
	"accepted_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"ended_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "terminal_links" ADD CONSTRAINT "terminal_links_terminal_organization_id_organizations_id_fk" FOREIGN KEY ("terminal_organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal_links" ADD CONSTRAINT "terminal_links_line_organization_id_organizations_id_fk" FOREIGN KEY ("line_organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal_links" ADD CONSTRAINT "terminal_links_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal_links" ADD CONSTRAINT "terminal_links_ended_by_user_id_users_id_fk" FOREIGN KEY ("ended_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "terminal_links_open_key" ON "terminal_links" USING btree ("terminal_organization_id","line_organization_id") WHERE "terminal_links"."status" in ('pending', 'active');--> statement-breakpoint
CREATE INDEX "terminal_links_line_idx" ON "terminal_links" USING btree ("line_organization_id","status");