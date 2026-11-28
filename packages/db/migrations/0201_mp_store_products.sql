-- Pazaryeri mağaza aynası (Trendyol / Hepsiburada): satıcının pazaryerindeki TÜM ürünleri (panelden gönderilmeyenler dahil).
-- Worker 30 dk'da bir + panelde "Yenile" ile tazelenir; panel yayınları (msc_publications) barkodla eşleştirilir.
CREATE TABLE IF NOT EXISTS mp_store_products (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  barcode text NOT NULL,
  title text NOT NULL DEFAULT '',
  stock_code text,
  brand text,
  category text,
  image text,
  product_url text,
  sale_price numeric(14,2),
  list_price numeric(14,2),
  quantity integer NOT NULL DEFAULT 0,
  vat_rate numeric(6,2),
  commission numeric(6,2),
  status text NOT NULL,
  status_reason text,
  content_id text,
  modified_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, barcode)
);
CREATE INDEX IF NOT EXISTS mp_store_products_tenant_channel_idx ON mp_store_products (tenant_id, channel_id, status);

CREATE TABLE IF NOT EXISTS mp_store_sync (
  channel_id uuid PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  running_since timestamptz,
  synced_at timestamptz,
  total integer NOT NULL DEFAULT 0,
  error text,
  error_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mp_store_products', 'mp_store_sync'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)$p$, t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app', t);
    END IF;
  END LOOP;
END $$;
