ALTER TABLE "master_stock_cards" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "msc_deleted_at_idx" ON "master_stock_cards" USING btree ("deleted_at");
