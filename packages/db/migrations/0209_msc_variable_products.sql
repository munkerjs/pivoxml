-- Varyasyonlu ürün (2026-11-30, Adım 1): elle renk grubu bir sitede TEK WooCommerce ürünü (type=variable) olarak yayınlanır.
-- Her renk kartı yine kendi kartıdır (fiyat/stok motoru aynı); yayını o ana ürünün bir VARYASYONUNA bağlanır:
--   msc_publications.woo_product_id = varyasyon id, woo_parent_id = ana ürün id (NULL = normal basit ürün yayını).
-- Ana ürün grup × site başına msc_variant_parents'ta. İdempotent.
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS woo_parent_id integer;

CREATE TABLE IF NOT EXISTS msc_variant_parents (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  group_key text NOT NULL,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  woo_product_id integer,
  title text NOT NULL DEFAULT '',
  attribute_id integer,
  media_ids integer[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_key, channel_id)
);
CREATE INDEX IF NOT EXISTS msc_variant_parents_channel_idx ON msc_variant_parents (tenant_id, channel_id);

ALTER TABLE msc_variant_parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE msc_variant_parents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON msc_variant_parents;
CREATE POLICY tenant_isolation ON msc_variant_parents
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON msc_variant_parents TO velocity_app;
  END IF;
END $$;
