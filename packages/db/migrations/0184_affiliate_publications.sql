-- Affiliate ürünlerin WooCommerce sitelerine yayını (harici ürün). (product, channel) tekil; woo_product_id sitede ürün,
-- status: published | error | removed. images_hash: görseller değişmedikçe yeniden gönderilmez (Woo her gönderimde
-- medyaya yeni kopya indirir). Sitede silinen ürün yeniden yayında yeniden oluşturulur (yaz-doğrula).
CREATE TABLE IF NOT EXISTS affiliate_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES affiliate_products(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  woo_product_id integer,
  images_hash text,
  status text NOT NULL DEFAULT 'published',
  last_error text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_publications_uniq ON affiliate_publications (product_id, channel_id);
CREATE INDEX IF NOT EXISTS affiliate_publications_channel_idx ON affiliate_publications (tenant_id, channel_id);

ALTER TABLE affiliate_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_publications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_publications;
CREATE POLICY tenant_isolation ON affiliate_publications
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_publications TO velocity_app;
  END IF;
END $$;
