CREATE TYPE "public"."feed_currency" AS ENUM('TRY', 'USD', 'EUR', 'GBP');--> statement-breakpoint
CREATE TYPE "public"."feed_fx_source" AS ENUM('tcmb', 'manual');--> statement-breakpoint
CREATE TYPE "public"."feed_match_method" AS ENUM('sku_sku', 'barcode_barcode', 'xmlid_sku', 'xmlid_barcode');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"name" text NOT NULL,
	"xml_url" text DEFAULT '' NOT NULL,
	"status" boolean DEFAULT true NOT NULL,
	"product_batch_size" integer DEFAULT 500 NOT NULL,
	"match_method" "feed_match_method" DEFAULT 'sku_sku' NOT NULL,
	"product_node_path" text,
	"auth_username" text,
	"auth_password_enc" text,
	"auth_headers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"encoding" text DEFAULT 'UTF-8' NOT NULL,
	"user_agent" text,
	"proxy_ip" text,
	"fallback_currency" "feed_currency" DEFAULT 'TRY' NOT NULL,
	"fx_source" "feed_fx_source" DEFAULT 'tcmb' NOT NULL,
	"schedule_status" boolean DEFAULT false NOT NULL,
	"cron_expr" text,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_feeds" ADD CONSTRAINT "supplier_feeds_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_feeds" ADD CONSTRAINT "supplier_feeds_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_feeds_tenant_idx" ON "supplier_feeds" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_feeds_supplier_idx" ON "supplier_feeds" USING btree ("supplier_id");