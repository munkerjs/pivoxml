ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "name_sim" numeric(5, 4);--> statement-breakpoint
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "match_status" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "chosen_feed_product_id" uuid;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_reconcile_items" ADD CONSTRAINT "channel_reconcile_items_chosen_fp_fk" FOREIGN KEY ("chosen_feed_product_id") REFERENCES "public"."feed_products"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
