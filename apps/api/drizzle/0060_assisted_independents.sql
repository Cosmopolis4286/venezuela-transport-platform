ALTER TABLE "access_codes" ADD COLUMN "kind" text DEFAULT 'driver' NOT NULL;--> statement-breakpoint
ALTER TABLE "access_codes" ADD COLUMN "document_type" text;--> statement-breakpoint
ALTER TABLE "access_codes" ADD COLUMN "document_number" text;--> statement-breakpoint
CREATE UNIQUE INDEX "provider_applications_open_document_key" ON "provider_applications" USING btree ("document_type","document_number") WHERE "provider_applications"."status" in ('draft', 'submitted', 'changes_requested');--> statement-breakpoint
CREATE UNIQUE INDEX "provider_applications_open_plate_key" ON "provider_applications" USING btree (("vehicle"->>'plate')) WHERE "provider_applications"."status" in ('draft', 'submitted', 'changes_requested') and "provider_applications"."vehicle" is not null;--> statement-breakpoint
ALTER TABLE "access_codes" ADD CONSTRAINT "access_codes_kind_check" CHECK ("access_codes"."kind" in ('driver', 'independent'));