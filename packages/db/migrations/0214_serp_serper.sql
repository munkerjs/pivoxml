-- SEO > Google arama sonuçları (serper.dev resmi ücretli SERP API'si, 2026-12-03 kullanıcı kararı). Google sonuç sayfası
-- KENDİMİZ kazınmaz. Hesap başına anahtar (şifreli) + aylık sayaç/üst sınır; sonuçlar (sorgu × ülke × dil) 14 gün önbellekte. İdempotent.
CREATE TABLE IF NOT EXISTS tenant_serp_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  api_key_enc text,
  gl text NOT NULL DEFAULT 'tr',
  hl text NOT NULL DEFAULT 'tr',
  monthly_limit integer NOT NULL DEFAULT 2000,
  usage_month text NOT NULL DEFAULT '',
  usage_count integer NOT NULL DEFAULT 0,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS serp_results (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  query_key text NOT NULL,
  gl text NOT NULL,
  hl text NOT NULL,
  query text NOT NULL,
  data jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, query_key, gl, hl)
);
CREATE INDEX IF NOT EXISTS serp_results_fetched_idx ON serp_results (tenant_id, fetched_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_serp_settings', 'serp_results'] LOOP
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
