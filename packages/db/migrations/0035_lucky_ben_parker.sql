CREATE TYPE "public"."feed_source_type" AS ENUM('xml', 'scraper');--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "source_type" "feed_source_type" DEFAULT 'xml' NOT NULL;