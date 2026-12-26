CREATE TABLE "route_geometries" (
	"route_id" uuid PRIMARY KEY NOT NULL,
	"points" jsonb NOT NULL,
	"point_count" integer NOT NULL,
	"length_km" numeric(7, 1) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "route_geometries" ADD CONSTRAINT "route_geometries_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;