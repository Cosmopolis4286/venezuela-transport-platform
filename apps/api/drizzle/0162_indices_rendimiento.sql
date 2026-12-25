CREATE INDEX "otp_challenges_user_idx" ON "otp_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "stops_location_geography_idx" ON "stops" USING gist (("location"::geography));--> statement-breakpoint
CREATE INDEX "problem_reports_user_idx" ON "problem_reports" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "problem_reports_trip_idx" ON "problem_reports" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "trips_service_date_idx" ON "trips" USING btree ("service_date");--> statement-breakpoint
CREATE INDEX "trips_route_idx" ON "trips" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "payments_user_idx" ON "payments" USING btree ("user_id");