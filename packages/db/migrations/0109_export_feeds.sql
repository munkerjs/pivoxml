-- Dışa Aktar (XML feed) + abonelik mail cron işaretleri
CREATE TABLE IF NOT EXISTS "export_feeds" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "currency" text NOT NULL DEFAULT 'TRY',
  "cron_expr" text NOT NULL DEFAULT 'manual',
  "fields" jsonb NOT NULL DEFAULT '[]',
  "token" text NOT NULL,
  "generated_xml" text,
  "item_count" integer NOT NULL DEFAULT 0,
  "fx_rate" numeric(12,6),
  "last_run_at" timestamptz,
  "last_error" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "export_feeds_tenant_idx" ON "export_feeds"("tenant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "export_feeds_token_idx" ON "export_feeds"("token");

CREATE TABLE IF NOT EXISTS "export_feed_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "export_id" uuid NOT NULL REFERENCES "export_feeds"("id") ON DELETE CASCADE,
  "msc_id" uuid NOT NULL REFERENCES "master_stock_cards"("id") ON DELETE CASCADE,
  "margin_type" text NOT NULL DEFAULT 'percent',
  "margin_value" numeric(12,2) NOT NULL DEFAULT '0',
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "export_feed_items_export_idx" ON "export_feed_items"("export_id");
CREATE UNIQUE INDEX IF NOT EXISTS "export_feed_items_uniq" ON "export_feed_items"("export_id","msc_id");

-- RLS (tenant izolasyonu — mevcut politika deseniyle aynı)
ALTER TABLE "export_feeds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "export_feed_items" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "export_feeds"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "export_feed_items"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "reminder_sent_at" timestamptz;
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "expired_notice_sent_at" timestamptz;
