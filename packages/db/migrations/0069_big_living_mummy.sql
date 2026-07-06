CREATE TABLE IF NOT EXISTS "channel_reconcile_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"woo_id" integer NOT NULL,
	"woo_name" text DEFAULT '' NOT NULL,
	"sku" text DEFAULT '' NOT NULL,
	"woo_price" numeric(14, 4),
	"woo_stock" integer,
	"matched" boolean DEFAULT false NOT NULL,
	"feed_name" text,
	"feed_sku" text,
	"cost_try" numeric(14, 4),
	"list_try" numeric(14, 4),
	"margin_pct" numeric(10, 2),
	"supplier_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_reconcile_items" ADD CONSTRAINT "channel_reconcile_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_reconcile_items" ADD CONSTRAINT "channel_reconcile_items_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reconcile_channel_idx" ON "channel_reconcile_items" USING btree ("channel_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reconcile_channel_matched_idx" ON "channel_reconcile_items" USING btree ("channel_id","matched");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reconcile_tenant_idx" ON "channel_reconcile_items" USING btree ("tenant_id");