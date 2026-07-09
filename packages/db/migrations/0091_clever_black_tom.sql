ALTER TYPE "public"."member_role" ADD VALUE IF NOT EXISTS 'supplier';--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN IF NOT EXISTS "supplier_id" uuid;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_portal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"product_limit" integer DEFAULT 500 NOT NULL,
	"fulfillment_mode" text DEFAULT 'pickup' NOT NULL,
	"safety_buffer" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_portal_supplier_id_unique" UNIQUE("supplier_id")
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"name" text NOT NULL,
	"barcode" text,
	"brand" text,
	"category" text,
	"price" numeric,
	"stock" integer DEFAULT 0 NOT NULL,
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"msc_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_portal" ADD CONSTRAINT "supplier_portal_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_portal" ADD CONSTRAINT "supplier_portal_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_portal_tenant_idx" ON "supplier_portal" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_tenant_supplier_idx" ON "supplier_products" USING btree ("tenant_id","supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_status_idx" ON "supplier_products" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_products_barcode_uq" ON "supplier_products" USING btree ("tenant_id","supplier_id","barcode");
