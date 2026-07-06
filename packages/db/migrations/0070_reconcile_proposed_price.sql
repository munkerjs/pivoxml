ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "feed_margin_pct" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "proposed_price" numeric(14, 4);
