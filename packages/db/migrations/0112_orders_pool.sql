-- Sipariş Havuzu (Faz 1): tüm kanalların (Woo + pazaryeri) siparişlerinin aktığı DB tablosu.
-- NOT: "order_status" adı billing.ts'e ait → burada "sales_order_status" kullanılır.
DO $$ BEGIN
  CREATE TYPE "order_source" AS ENUM ('woocommerce','smartstore','trendyol','hepsiburada','n11','shop');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "sales_order_status" AS ENUM ('pending','processing','shipped','delivered','cancelled','returned','refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "source" "order_source" NOT NULL,
  "channel_id" uuid,
  "external_order_no" text NOT NULL,
  "order_number" text,
  "order_date" timestamptz,
  "status" text,
  "normalized_status" "sales_order_status" NOT NULL DEFAULT 'pending',
  "customer_name" text,
  "customer_email" text,
  "customer_phone" text,
  "currency" text NOT NULL DEFAULT 'TRY',
  "total_amount" numeric(14,2),
  "cost_total" numeric(14,2),
  "profit_total" numeric(14,2),
  "shipping_address" text,
  "cargo_provider" text,
  "cargo_tracking_number" text,
  "note" text,
  "raw" jsonb,
  "read_only" boolean NOT NULL DEFAULT false,
  "synced_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "orders_tenant_date_idx" ON "orders"("tenant_id","order_date");
CREATE INDEX IF NOT EXISTS "orders_tenant_status_idx" ON "orders"("tenant_id","normalized_status");
CREATE INDEX IF NOT EXISTS "orders_tenant_source_idx" ON "orders"("tenant_id","source");
-- Dedup/upsert anahtarı. Faz 1'de channel_id daima dolu (woo/pazaryeri = kanal).
CREATE UNIQUE INDEX IF NOT EXISTS "orders_dedup_uniq" ON "orders"("tenant_id","source","channel_id","external_order_no");

CREATE TABLE IF NOT EXISTS "order_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
  "product_name" text,
  "sku" text,
  "barcode" text,
  "quantity" integer NOT NULL DEFAULT 1,
  "unit_price" numeric(14,2),
  "msc_id" uuid,
  "unit_cost" numeric(14,2),
  "line_profit" numeric(14,2)
);
CREATE INDEX IF NOT EXISTS "order_items_order_idx" ON "order_items"("order_id");

-- RLS (tenant izolasyonu — mevcut politika deseniyle aynı)
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "orders"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "order_items"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
