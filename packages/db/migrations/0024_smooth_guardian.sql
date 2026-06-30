ALTER TABLE "feed_products" ADD COLUMN "gtin" text;--> statement-breakpoint
ALTER TABLE "feed_run_events" ADD COLUMN "product_name" text;--> statement-breakpoint
ALTER TABLE "feed_run_events" ADD COLUMN "product_sku" text;--> statement-breakpoint
ALTER TABLE "feed_run_events" ADD COLUMN "product_price" text;--> statement-breakpoint
ALTER TABLE "feed_run_events" ADD COLUMN "product_stock" text;