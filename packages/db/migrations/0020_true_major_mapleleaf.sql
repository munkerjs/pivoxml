CREATE TABLE IF NOT EXISTS "feed_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"feed_id" uuid NOT NULL,
	"supplier_id" uuid,
	"name" text,
	"sku" text,
	"match_value" text DEFAULT '' NOT NULL,
	"mpn" text,
	"brand" text,
	"description" text,
	"short_description" text,
	"price" numeric(14, 4),
	"price_converted" numeric(14, 4),
	"currency" text,
	"vat" numeric(6, 2),
	"stock" integer,
	"min_order" integer,
	"max_order" integer,
	"stock_unit" text,
	"en" numeric(12, 3),
	"boy" numeric(12, 3),
	"yukseklik" numeric(12, 3),
	"genislik" numeric(12, 3),
	"weight" numeric(12, 3),
	"extra_shipping" numeric(12, 2),
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" boolean DEFAULT true NOT NULL,
	"data_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feed_products" ADD CONSTRAINT "feed_products_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feed_products" ADD CONSTRAINT "feed_products_feed_id_supplier_feeds_id_fk" FOREIGN KEY ("feed_id") REFERENCES "public"."supplier_feeds"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feed_products" ADD CONSTRAINT "feed_products_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feed_products_feed_idx" ON "feed_products" USING btree ("feed_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feed_products_match_idx" ON "feed_products" USING btree ("feed_id","match_value");