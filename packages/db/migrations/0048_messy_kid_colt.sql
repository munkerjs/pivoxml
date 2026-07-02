ALTER TYPE "public"."publication_status" ADD VALUE 'removed';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid,
	"feed_product_id" uuid,
	"result" jsonb NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "product_analyses" ADD CONSTRAINT "product_analyses_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "product_analyses" ADD CONSTRAINT "product_analyses_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "product_analyses" ADD CONSTRAINT "product_analyses_feed_product_id_feed_products_id_fk" FOREIGN KEY ("feed_product_id") REFERENCES "public"."feed_products"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_analyses_tenant_idx" ON "product_analyses" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "product_analyses_msc_uniq" ON "product_analyses" USING btree ("msc_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "product_analyses_feed_uniq" ON "product_analyses" USING btree ("feed_product_id");