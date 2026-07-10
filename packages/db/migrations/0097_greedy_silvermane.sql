ALTER TABLE "discover_listings" ADD COLUMN IF NOT EXISTS "delivery_days" integer;--> statement-breakpoint
ALTER TABLE "supplier_products" ADD COLUMN IF NOT EXISTS "delivery_days" integer;
