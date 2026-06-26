ALTER TABLE "platform_settings" ADD COLUMN "anthropic_model" text DEFAULT 'claude-sonnet-4-6' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "ga_measurement_id" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "recaptcha_site_key" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "recaptcha_secret_key_enc" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payment_provider" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payment_public_key" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "payment_secret_key_enc" text;