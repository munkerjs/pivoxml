ALTER TABLE "supplier_feeds" ADD COLUMN "sample_cache" jsonb;--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "sample_cached_at" timestamp with time zone;