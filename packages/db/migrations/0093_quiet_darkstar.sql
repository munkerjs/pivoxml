ALTER TABLE "supplier_portal" ADD COLUMN IF NOT EXISTS "price_vat_mode" text DEFAULT 'included' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "sku" text;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "description" text;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "supply_commitment" boolean DEFAULT false NOT NULL;
