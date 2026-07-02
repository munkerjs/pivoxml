CREATE TYPE "public"."msc_price_strategy" AS ENUM('cheapest', 'primary', 'manual');--> statement-breakpoint
CREATE TYPE "public"."msc_stock_strategy" AS ENUM('sum', 'price_source', 'max');--> statement-breakpoint
CREATE TYPE "public"."merge_suggestion_method" AS ENUM('barcode', 'trigram');--> statement-breakpoint
CREATE TYPE "public"."merge_suggestion_status" AS ENUM('pending', 'merged', 'rejected');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "merge_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid NOT NULL,
	"candidate_feed_product_id" uuid NOT NULL,
	"method" "merge_suggestion_method" NOT NULL,
	"score" numeric(4, 3) DEFAULT '0' NOT NULL,
	"status" "merge_suggestion_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "msc_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid NOT NULL,
	"feed_product_id" uuid NOT NULL,
	"feed_id" uuid,
	"supplier_id" uuid,
	"is_primary" boolean DEFAULT false NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "master_stock_cards" ADD COLUMN "price_strategy" "msc_price_strategy" DEFAULT 'primary' NOT NULL;--> statement-breakpoint
ALTER TABLE "master_stock_cards" ADD COLUMN "stock_strategy" "msc_stock_strategy" DEFAULT 'price_source' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "merge_suggestions" ADD CONSTRAINT "merge_suggestions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "merge_suggestions" ADD CONSTRAINT "merge_suggestions_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "merge_suggestions" ADD CONSTRAINT "merge_suggestions_candidate_feed_product_id_feed_products_id_fk" FOREIGN KEY ("candidate_feed_product_id") REFERENCES "public"."feed_products"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_sources" ADD CONSTRAINT "msc_sources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_sources" ADD CONSTRAINT "msc_sources_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_sources" ADD CONSTRAINT "msc_sources_feed_product_id_feed_products_id_fk" FOREIGN KEY ("feed_product_id") REFERENCES "public"."feed_products"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_sources" ADD CONSTRAINT "msc_sources_feed_id_supplier_feeds_id_fk" FOREIGN KEY ("feed_id") REFERENCES "public"."supplier_feeds"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_sources" ADD CONSTRAINT "msc_sources_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merge_suggestions_msc_idx" ON "merge_suggestions" USING btree ("msc_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merge_suggestions_status_idx" ON "merge_suggestions" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "merge_suggestions_pair_uniq" ON "merge_suggestions" USING btree ("msc_id","candidate_feed_product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "msc_sources_msc_idx" ON "msc_sources" USING btree ("msc_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "msc_sources_msc_feed_uniq" ON "msc_sources" USING btree ("msc_id","feed_product_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "msc_sources_feed_uniq" ON "msc_sources" USING btree ("feed_product_id");