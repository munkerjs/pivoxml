CREATE TABLE IF NOT EXISTS "channel_sync_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"msc_id" uuid,
	"sku" text DEFAULT '' NOT NULL,
	"action" text NOT NULL,
	"sale_price" numeric(14, 4),
	"quantity" integer,
	"batch_id" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_channel_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_msc_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_logs_channel_idx" ON "channel_sync_logs" USING btree ("channel_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_logs_tenant_idx" ON "channel_sync_logs" USING btree ("tenant_id");
