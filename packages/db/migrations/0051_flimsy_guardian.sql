ALTER TABLE "scrape_targets" ADD COLUMN "name_sel" text;--> statement-breakpoint
ALTER TABLE "scrape_targets" ADD COLUMN "name_type" "selector_type" DEFAULT 'css' NOT NULL;--> statement-breakpoint
ALTER TABLE "scrape_targets" ADD COLUMN "prices_vat_included" boolean DEFAULT true NOT NULL;