ALTER TYPE "public"."channel_type" ADD VALUE IF NOT EXISTS 'trendyol';--> statement-breakpoint
ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "seller_id" text;--> statement-breakpoint
ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "test_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "mp_attributes" jsonb;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "mp_batch_id" text;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "cargo_company_id" integer;
