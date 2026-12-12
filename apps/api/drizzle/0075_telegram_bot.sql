CREATE TYPE "public"."telegram_app" AS ENUM('passenger', 'transport');--> statement-breakpoint
CREATE TYPE "public"."telegram_chat_state" AS ENUM('menu', 'taxi_address', 'taxi_passengers');--> statement-breakpoint
CREATE TYPE "public"."telegram_locale" AS ENUM('es', 'en', 'pt-BR');--> statement-breakpoint
ALTER TYPE "public"."notification_channel" ADD VALUE 'telegram';--> statement-breakpoint
CREATE TABLE "telegram_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"app" "telegram_app" NOT NULL,
	"username" text,
	"locale" "telegram_locale" DEFAULT 'es' NOT NULL,
	"state" "telegram_chat_state" DEFAULT 'menu' NOT NULL,
	"draft" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_update_id" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_link_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"user_id" uuid NOT NULL,
	"app" "telegram_app" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telegram_chats" ADD CONSTRAINT "telegram_chats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_chats_user_app_key" ON "telegram_chats" USING btree ("user_id","app");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_chats_chat_app_key" ON "telegram_chats" USING btree ("chat_id","app");--> statement-breakpoint
CREATE INDEX "telegram_chats_chat_idx" ON "telegram_chats" USING btree ("chat_id");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_link_codes_hash_key" ON "telegram_link_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "telegram_link_codes_expiry_idx" ON "telegram_link_codes" USING btree ("expires_at");