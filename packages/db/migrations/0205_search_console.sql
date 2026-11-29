-- SEO > Search Console (PivoSEO'dan taşıma, Faz 1). Google Search Console resmi API'si (yalnız okuma, webmasters.readonly);
-- Google sonuç sayfası KAZINMAZ. Bağlantı hesap başına (sırlar şifreli; istemci boşsa Google Ads istemcisi kullanılır),
-- site ↔ mülk eşlemesi kanal başına, ham veri sayfa × sorgu × gün (sıralama takibi Faz 2 bunu okur). İdempotent.
CREATE TABLE IF NOT EXISTS tenant_search_console (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  client_id text NOT NULL DEFAULT '',
  client_secret_enc text,
  refresh_token_enc text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gsc_sites (
  channel_id uuid PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property text NOT NULL,            -- "sc-domain:ornek.com" | "https://www.ornek.com/"
  country text NOT NULL DEFAULT 'tur', -- Search Console ülke kodu (ISO 3166-1 alpha-3) ya da 'all'
  synced_through date,               -- kesin (final) verisi alınan son gün
  synced_at timestamptz,
  running_since timestamptz,
  last_error text,
  error_at timestamptz,
  rows_last integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gsc_sites_tenant_idx ON gsc_sites (tenant_id);

CREATE TABLE IF NOT EXISTS gsc_page_query_daily (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  day date NOT NULL,
  page text NOT NULL,
  query text NOT NULL,
  clicks integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  position real NOT NULL DEFAULT 0,
  PRIMARY KEY (channel_id, day, page, query)
);
CREATE INDEX IF NOT EXISTS gsc_pqd_channel_page_idx ON gsc_page_query_daily (channel_id, page, day);
CREATE INDEX IF NOT EXISTS gsc_pqd_tenant_idx ON gsc_page_query_daily (tenant_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_search_console', 'gsc_sites', 'gsc_page_query_daily'] LOOP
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
