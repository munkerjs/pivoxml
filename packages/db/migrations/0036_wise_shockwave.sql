CREATE TYPE "public"."msc_margin_type" AS ENUM('percent', 'fixed', 'multiplier');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "master_stock_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"feed_id" uuid,
	"supplier_id" uuid,
	"source_feed_product_id" uuid,
	"name" text DEFAULT '' NOT NULL,
	"sku" text,
	"barcode" text,
	"model_no" text,
	"brand" text,
	"category" text,
	"short_description" text,
	"long_description" text,
	"published" boolean DEFAULT false NOT NULL,
	"list_price" numeric(14, 4),
	"cost_currency" text DEFAULT 'TRY' NOT NULL,
	"fx_rate" numeric(14, 6) DEFAULT '1' NOT NULL,
	"discount1" numeric(6, 2),
	"discount2" numeric(6, 2),
	"discount3" numeric(6, 2),
	"discount4" numeric(6, 2),
	"discount5" numeric(6, 2),
	"margin_value" numeric(14, 4),
	"margin_type" "msc_margin_type" DEFAULT 'percent' NOT NULL,
	"vat_rate" numeric(6, 2),
	"sale_currency" text DEFAULT 'TRY' NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"min_stock" integer,
	"max_stock" integer,
	"order_increment" integer DEFAULT 1 NOT NULL,
	"unit" text,
	"weight" numeric(12, 3),
	"en" numeric(12, 3),
	"boy" numeric(12, 3),
	"yukseklik" numeric(12, 3),
	"extra_shipping" numeric(12, 2),
	"meta_title" text,
	"meta_description" text,
	"meta_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sef_url" text,
	"locked_fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_stock_cards" ADD CONSTRAINT "master_stock_cards_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_stock_cards" ADD CONSTRAINT "master_stock_cards_feed_id_supplier_feeds_id_fk" FOREIGN KEY ("feed_id") REFERENCES "public"."supplier_feeds"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_stock_cards" ADD CONSTRAINT "master_stock_cards_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_stock_cards" ADD CONSTRAINT "master_stock_cards_source_feed_product_id_feed_products_id_fk" FOREIGN KEY ("source_feed_product_id") REFERENCES "public"."feed_products"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "master_stock_cards_tenant_idx" ON "master_stock_cards" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "master_stock_cards_source_uniq" ON "master_stock_cards" USING btree ("tenant_id","source_feed_product_id");