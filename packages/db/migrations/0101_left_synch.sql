ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "custom_pricing" jsonb;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN IF NOT EXISTS "is_custom" boolean DEFAULT false NOT NULL;