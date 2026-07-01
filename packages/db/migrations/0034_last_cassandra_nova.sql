ALTER TABLE "feed_products" ADD COLUMN "last_seen_run_id" uuid;--> statement-breakpoint
ALTER TABLE "feed_products" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "new_product_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feed_products_removed_idx" ON "feed_products" USING btree ("feed_id","removed_at");