CREATE TYPE "public"."reprice_effect" AS ENUM('percent_below', 'fixed_below');--> statement-breakpoint
CREATE TYPE "public"."reprice_scope" AS ENUM('all', 'brand', 'category');--> statement-breakpoint
CREATE TYPE "public"."selector_type" AS ENUM('css', 'xpath');--> statement-breakpoint
CREATE TYPE "public"."target_health" AS ENUM('ok', 'failing');--> statement-breakpoint
CREATE TYPE "public"."ua_preset" AS ENUM('chrome', 'googlebot', 'bingbot', 'custom');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "competitor_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"url" text NOT NULL,
	"last_price" numeric(14, 4),
	"last_sale_price" numeric(14, 4),
	"last_stock" text,
	"last_scraped_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "competitor_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"price" numeric(14, 4),
	"sale_price" numeric(14, 4),
	"stock" text,
	"brand" text,
	"category" text,
	"sku" text,
	"scraped_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "repricing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"scope" "reprice_scope" DEFAULT 'all' NOT NULL,
	"scope_value" text,
	"effect_type" "reprice_effect" DEFAULT 'percent_below' NOT NULL,
	"effect_value" numeric(10, 2) DEFAULT '0' NOT NULL,
	"min_margin_pct" numeric(6, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "scrape_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"base_url" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"ua_preset" "ua_preset" DEFAULT 'chrome' NOT NULL,
	"ua_custom" text,
	"brand_sel" text,
	"brand_type" "selector_type" DEFAULT 'css' NOT NULL,
	"breadcrumb_sel" text,
	"breadcrumb_type" "selector_type" DEFAULT 'css' NOT NULL,
	"price_sel" text,
	"price_type" "selector_type" DEFAULT 'css' NOT NULL,
	"sale_price_sel" text,
	"sale_price_type" "selector_type" DEFAULT 'css' NOT NULL,
	"sku_sel" text,
	"sku_type" "selector_type" DEFAULT 'css' NOT NULL,
	"stock_sel" text,
	"stock_type" "selector_type" DEFAULT 'css' NOT NULL,
	"cron" text DEFAULT 'manual' NOT NULL,
	"schedule_active" boolean DEFAULT false NOT NULL,
	"last_run_at" timestamp with time zone,
	"health" "target_health" DEFAULT 'ok' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "master_stock_cards" ADD COLUMN "reprice_price" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "master_stock_cards" ADD COLUMN "reprice_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "master_stock_cards" ADD COLUMN "reprice_updated_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "competitor_links" ADD CONSTRAINT "competitor_links_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "competitor_links" ADD CONSTRAINT "competitor_links_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "competitor_links" ADD CONSTRAINT "competitor_links_target_id_scrape_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."scrape_targets"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "competitor_observations" ADD CONSTRAINT "competitor_observations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "competitor_observations" ADD CONSTRAINT "competitor_observations_link_id_competitor_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."competitor_links"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "repricing_rules" ADD CONSTRAINT "repricing_rules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scrape_targets" ADD CONSTRAINT "scrape_targets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "competitor_links_msc_idx" ON "competitor_links" USING btree ("msc_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "competitor_links_target_idx" ON "competitor_links" USING btree ("target_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "competitor_links_msc_url_uniq" ON "competitor_links" USING btree ("msc_id","url");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "competitor_observations_link_idx" ON "competitor_observations" USING btree ("link_id","scraped_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "repricing_rules_tenant_idx" ON "repricing_rules" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scrape_targets_tenant_idx" ON "scrape_targets" USING btree ("tenant_id");