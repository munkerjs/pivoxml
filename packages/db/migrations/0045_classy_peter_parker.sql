ALTER TABLE "supplier_feeds" ADD COLUMN "discounts_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "default_profit_margin" numeric(6, 2);