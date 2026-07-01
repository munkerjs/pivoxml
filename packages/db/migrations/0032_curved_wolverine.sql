ALTER TABLE "feed_field_mappings" ADD COLUMN "affix_value" text;--> statement-breakpoint
ALTER TABLE "feed_field_mappings" ADD COLUMN "affix_side" text DEFAULT 'right' NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_products" ADD COLUMN "category" text;