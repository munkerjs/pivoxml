-- "Amazon'dan satın al" tıklamaları: günlük toplam (ürün × site × gün × cihaz). Kişisel veri (IP/UA) saklanmaz.
-- Oturumsuz /api/affiliate/click imzalı token'dan tenant'ı çözer ve withTenant ile yazar (RLS korunur).
CREATE TABLE IF NOT EXISTS affiliate_clicks (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES affiliate_products(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  day date NOT NULL,
  device text NOT NULL DEFAULT 'd',
  clicks integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, channel_id, day, device)
);
CREATE INDEX IF NOT EXISTS affiliate_clicks_tenant_day_idx ON affiliate_clicks (tenant_id, day);

ALTER TABLE affiliate_clicks ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_clicks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_clicks;
CREATE POLICY tenant_isolation ON affiliate_clicks
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_clicks TO velocity_app;
  END IF;
END $$;
