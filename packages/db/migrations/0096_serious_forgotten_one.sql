CREATE TABLE IF NOT EXISTS "discover_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"msc_id" uuid NOT NULL,
	"markup_pct" numeric(6, 2) DEFAULT '0' NOT NULL,
	"price" numeric DEFAULT '0' NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_orders" ALTER COLUMN "supplier_id" DROP NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "discover_listings" ADD CONSTRAINT "discover_listings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "discover_listings" ADD CONSTRAINT "discover_listings_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "discover_listings_msc_uq" ON "discover_listings" USING btree ("tenant_id","msc_id");