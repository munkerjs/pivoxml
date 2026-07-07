ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "vat_rate" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_extras" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'fixed' NOT NULL;
