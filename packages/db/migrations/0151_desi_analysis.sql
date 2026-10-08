-- Desi Analizi: ürün ölçü tahminleri (AI/elle), site+kargo bazlı hesaplanmış kâr satırları ve tenant ayarları.
-- Ürün kartına (master_stock_cards) YAZILMAZ; kullanıcı "Ölçüleri karta yaz" deyince karta geçer.
CREATE TABLE IF NOT EXISTS msc_desi_estimates (
 msc_id uuid PRIMARY KEY REFERENCES master_stock_cards(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 en numeric(10,2), boy numeric(10,2), yukseklik numeric(10,2), weight numeric(12,3),
 source text NOT NULL,                 -- 'ai' | 'manual'
 confidence numeric(4,2),
 basis_hash text,                      -- ad+kategori+ağırlık özeti: değişmedikçe AI'a yeniden gidilmez
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS msc_desi_estimates_tenant_idx ON msc_desi_estimates(tenant_id);

CREATE TABLE IF NOT EXISTS desi_analysis_rows (
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
 msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
 en numeric(10,2), boy numeric(10,2), yukseklik numeric(10,2), weight numeric(12,3),
 desi numeric(10,2),
 desi_source text NOT NULL,            -- 'card' | 'manual' | 'ai' | 'weight' | 'unknown'
 shipping_cost numeric(12,2),          -- firma ücreti (KDV hariç, ekstralar dahil)
 shipping_to_us numeric(12,2),         -- müşteri payı düşülmüş, bize kalan kargo (KDV hariç)
 sale_price numeric(12,2),             -- sitedeki satış (KDV dahil)
 sale_ex_vat numeric(12,2),
 net_cost numeric(12,2),
 net_profit numeric(12,2),
 status text NOT NULL,                 -- 'loss' | 'low' | 'profit' | 'unknown'
 computed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (channel_id, msc_id)
);
CREATE INDEX IF NOT EXISTS desi_analysis_rows_tenant_channel_idx ON desi_analysis_rows(tenant_id, channel_id, status);

CREATE TABLE IF NOT EXISTS desi_analysis_settings (
 tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['msc_desi_estimates','desi_analysis_rows','desi_analysis_settings'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
 EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)',t);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app',t);
 END IF;
 END LOOP;
END $$;
