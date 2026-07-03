CREATE TYPE "public"."smart_match_field" AS ENUM('sku', 'mpn');--> statement-breakpoint
ALTER TABLE "channels" ADD COLUMN "smart_match_field" "smart_match_field" DEFAULT 'sku' NOT NULL;