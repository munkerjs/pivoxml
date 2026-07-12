-- Kargo/Sevkiyat entegrasyonu: shipping_carriers'a firma-bazlı entegrasyon config + order_shipments tablosu.
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "provider_type" text NOT NULL DEFAULT 'manual';
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "credentials_enc" text;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "sender_info" jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "test_mode" boolean NOT NULL DEFAULT true;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "shipping_enabled" boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "order_shipments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
  "carrier_id" uuid REFERENCES "shipping_carriers"("id") ON DELETE SET NULL,
  "provider_type" text NOT NULL,
  "tracking_no" text,
  "barcode" text,
  "label_format" text,
  "label_data" text,
  "status" text NOT NULL DEFAULT 'created',
  "raw_response" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "order_shipments_order_idx" ON "order_shipments"("order_id");

ALTER TABLE "order_shipments" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "order_shipments"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
