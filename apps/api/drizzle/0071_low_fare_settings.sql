ALTER TABLE "platform_settings" ADD COLUMN "low_fare_ratio_percent" smallint DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "low_fare_min_rides" smallint DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "low_fare_window_days" smallint DEFAULT 30 NOT NULL;