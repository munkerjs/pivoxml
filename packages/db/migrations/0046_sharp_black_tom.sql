ALTER TYPE "public"."channel_type" ADD VALUE 'smartstore';--> statement-breakpoint
ALTER TABLE "channels" ADD COLUMN "prices_tax_inclusive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN "external_sku" text;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN "quantity_unit_id" integer;--> statement-breakpoint
ALTER TABLE "msc_publications" ADD COLUMN "tax_category_id" integer;