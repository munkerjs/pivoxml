-- Affiliate hesap ayarları (tenant başına tek satır): varsayılan Amazon Ortaklık kimliği (tag) — platformda ülkeye özel kimlik
-- yoksa linklere bu eklenir — ve veri toplama sağlayıcısı (scrape.do; token şifreli, bu ayki kredi sayacı bizim tarafımızda).
CREATE TABLE IF NOT EXISTS affiliate_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  amazon_tag text NOT NULL DEFAULT '',
  scrapedo_token_enc text,
  scrape_mode text NOT NULL DEFAULT 'auto',
  scrape_super boolean NOT NULL DEFAULT false,
  usage_month text NOT NULL DEFAULT '',
  usage_credits integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE affiliate_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_settings;
CREATE POLICY tenant_isolation ON affiliate_settings
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_settings TO velocity_app;
  END IF;
END $$;
