CREATE TYPE "public"."channel_auth_method" AS ENUM('rest_api', 'app_password');--> statement-breakpoint
CREATE TYPE "public"."channel_type" AS ENUM('woocommerce');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "channel_type" DEFAULT 'woocommerce' NOT NULL,
	"store_url" text DEFAULT '' NOT NULL,
	"auth_method" "channel_auth_method" DEFAULT 'app_password' NOT NULL,
	"consumer_key" text,
	"consumer_secret_enc" text,
	"username" text,
	"app_password_enc" text,
	"status" boolean DEFAULT true NOT NULL,
	"last_connected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channels" ADD CONSTRAINT "channels_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channels_tenant_idx" ON "channels" USING btree ("tenant_id");