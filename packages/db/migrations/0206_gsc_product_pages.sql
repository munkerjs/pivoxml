-- SEO > Sıralama Takibi (Faz 2): sitedeki yayındaki ürünlerin adresleri (Woo REST'ten günde bir, yalnız okuma).
-- Search Console sayfa verisi bu adreslerle ürüne bağlanır. path = host'suz, çözülmüş (decode), küçük harf, sondaki / yok. İdempotent.
CREATE TABLE IF NOT EXISTS gsc_product_pages (
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  woo_id bigint NOT NULL,
  path text NOT NULL,
  name text NOT NULL DEFAULT '',
  sku text,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, woo_id)
);
CREATE INDEX IF NOT EXISTS gsc_product_pages_tenant_idx ON gsc_product_pages (tenant_id);
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS pages_synced_at timestamptz;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS pages_count integer NOT NULL DEFAULT 0;

ALTER TABLE gsc_product_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE gsc_product_pages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON gsc_product_pages;
CREATE POLICY tenant_isolation ON gsc_product_pages
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON gsc_product_pages TO velocity_app;
  END IF;
END $$;
