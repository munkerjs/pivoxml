ALTER TABLE "feed_field_mappings" ADD COLUMN "source_paths" jsonb;--> statement-breakpoint
ALTER TABLE "feed_field_mappings" ADD COLUMN "combine_mode" text DEFAULT 'join' NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_field_mappings" ADD COLUMN "combine_separator" text DEFAULT '' NOT NULL;