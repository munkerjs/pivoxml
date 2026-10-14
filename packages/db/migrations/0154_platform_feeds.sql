-- Platform Feedleri (Araçlar): site başına birden çok feed (Google Merchant / Meta / Akakçe), her biri kendi
-- filtre + kural + ayarıyla site aynasından (site_products) üretilir. site_feeds artık yalnız ayna senkron durumudur.
CREATE TABLE IF NOT EXISTS platform_feeds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
 name text NOT NULL,
 platform text NOT NULL,                        -- google | meta | akakce
 token text NOT NULL UNIQUE,
 enabled boolean NOT NULL DEFAULT true,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,   -- marka yedeği, kategori, kargo, fiyat ayarı, başlık şablonu, utm…
 filters jsonb NOT NULL DEFAULT '{}'::jsonb,    -- hızlı filtreler + özel koşullar
 rules jsonb NOT NULL DEFAULT '[]'::jsonb,      -- sıralı kurallar (koşul + eylem)
 output_gz bytea, generated_at timestamptz, error text,
 stats jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_feeds_tenant_idx ON platform_feeds(tenant_id);
CREATE INDEX IF NOT EXISTS platform_feeds_channel_idx ON platform_feeds(channel_id);

ALTER TABLE site_feeds DROP COLUMN IF EXISTS google_gz;
ALTER TABLE site_feeds DROP COLUMN IF EXISTS akakce_gz;
ALTER TABLE site_feeds DROP COLUMN IF EXISTS token;

DO $$ BEGIN
 ALTER TABLE platform_feeds ENABLE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS tenant_isolation ON platform_feeds;
 CREATE POLICY tenant_isolation ON platform_feeds USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON platform_feeds TO velocity_app;
 END IF;
END $$;
