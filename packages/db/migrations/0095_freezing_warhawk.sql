ALTER TABLE "supplier_orders" ADD COLUMN IF NOT EXISTS "buyer_supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "discoverable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "discover_markup_pct" numeric(6, 2);
