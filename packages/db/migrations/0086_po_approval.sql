ALTER TABLE "purchasing_settings" ADD COLUMN IF NOT EXISTS "approval_threshold" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN IF NOT EXISTS "approved_at" timestamp with time zone;
