DROP INDEX IF EXISTS "feed_products_match_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "feed_products_match_uniq" ON "feed_products" USING btree ("feed_id","match_value");