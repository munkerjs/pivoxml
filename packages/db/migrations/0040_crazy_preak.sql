CREATE TYPE "public"."publication_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "msc_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"woo_product_id" integer,
	"tax_class" text,
	"brand_id" integer,
	"brand_name" text,
	"category_id" integer,
	"category_name" text,
	"manual_stock" integer DEFAULT 0 NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"sale_enabled" boolean DEFAULT false NOT NULL,
	"sale_percent" numeric(6, 2),
	"sale_from" timestamp with time zone,
	"sale_to" timestamp with time zone,
	"status" "publication_status" DEFAULT 'draft' NOT NULL,
	"media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_publications" ADD CONSTRAINT "msc_publications_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_publications" ADD CONSTRAINT "msc_publications_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "msc_publications" ADD CONSTRAINT "msc_publications_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "msc_publications_msc_idx" ON "msc_publications" USING btree ("msc_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "msc_publications_msc_channel_uniq" ON "msc_publications" USING btree ("msc_id","channel_id");