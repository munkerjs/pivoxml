ALTER TABLE "ai_usage_logs" ADD COLUMN "feature" text;--> statement-breakpoint
ALTER TABLE "ai_usage_logs" ADD COLUMN "status" text DEFAULT 'ok' NOT NULL;