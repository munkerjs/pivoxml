-- Site XML feedleri (Google Merchant + Akakçe) pivoxml'de üretilir (WP eklentisinden bağımsız).
-- site_products: sitenin WooCommerce kataloğunun aynası (pivoxml'de olmayan ürünler dahil).
-- site_feeds: site başına feed ayarı, senkron durumu ve gzip'li son çıktı.
CREATE TABLE IF NOT EXISTS site_products (
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
 woo_id bigint NOT NULL,
 parent_id bigint,                         -- varyasyonda üst ürün
 kind text NOT NULL,                       -- 'simple' | 'variable' | 'variation' | 'other'
 status text NOT NULL,                     -- publish | draft | private ...
 visible boolean NOT NULL DEFAULT true,    -- catalog_visibility <> hidden
 purchasable boolean NOT NULL DEFAULT true,
 sku text, gtin text, mpn text, brand text,
 name text NOT NULL DEFAULT '',
 variant_suffix text,                      -- varyasyon seçenekleri ("Kırmızı, M")
 description text, short_description text,
 link text, image text, gallery jsonb NOT NULL DEFAULT '[]'::jsonb,
 regular_price numeric(14,4), sale_price numeric(14,4), on_sale boolean NOT NULL DEFAULT false,
 tax_class text NOT NULL DEFAULT '',
 stock_status text, stock_quantity integer,
 category_paths jsonb NOT NULL DEFAULT '[]'::jsonb, first_category text,
 delivery_days integer, preorder boolean NOT NULL DEFAULT false, condition text,
 modified_at timestamptz, synced_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (channel_id, woo_id)
);
CREATE INDEX IF NOT EXISTS site_products_tenant_channel_idx ON site_products(tenant_id, channel_id);
CREATE INDEX IF NOT EXISTS site_products_parent_idx ON site_products(channel_id, parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS site_feeds (
 channel_id uuid PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 token text NOT NULL UNIQUE,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,   -- brandFallback, googleCategory, akakceFreeMin, akakceFlatCost, taxRates
 full_synced_at timestamptz, incremental_synced_at timestamptz, sync_error text,
 dirty_at timestamptz, generated_at timestamptz,
 google_gz bytea, akakce_gz bytea,
 stats jsonb NOT NULL DEFAULT '{}'::jsonb,      -- ürün/atlanan sayıları + atlama nedenleri
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_feeds_tenant_idx ON site_feeds(tenant_id);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['site_products','site_feeds'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
 EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)',t);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app',t);
 END IF;
 END LOOP;
END $$;
