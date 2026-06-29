ALTER TABLE "packages" ADD COLUMN "discount_monthly_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "discount_yearly_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "discount_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "discount_ends_at" timestamp with time zone;