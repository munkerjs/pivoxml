ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "order_email" text;--> statement-breakpoint
ALTER TABLE "purchasing_settings" ADD COLUMN IF NOT EXISTS "auto_cron" text;
