ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "adopted_msc_id" uuid;--> statement-breakpoint
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "adopted_created" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_reconcile_items" ADD CONSTRAINT "channel_reconcile_items_adopted_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("adopted_msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
