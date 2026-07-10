CREATE TABLE IF NOT EXISTS "supplier_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"channel_id" uuid,
	"external_order_no" text NOT NULL,
	"customer_name" text,
	"product_name" text NOT NULL,
	"barcode" text,
	"sku" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price" numeric,
	"msc_id" uuid,
	"fulfillment_mode" text DEFAULT 'pickup' NOT NULL,
	"status" text DEFAULT 'awaiting' NOT NULL,
	"tracking_number" text,
	"cargo_provider" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_orders_tenant_supplier_idx" ON "supplier_orders" USING btree ("tenant_id","supplier_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_orders_tenant_status_idx" ON "supplier_orders" USING btree ("tenant_id","status");