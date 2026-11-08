-- Entegrasyonlar > Google Ads (Anahtar Kelime Planlayıcı) ve Affiliate > Sosyal Medya (Pinterest; YouTube aynı tablolara eklenecek). Sırlar şifreli. İdempotent.
CREATE TABLE IF NOT EXISTS tenant_google_ads (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  client_id text NOT NULL DEFAULT '',
  client_secret_enc text,
  developer_token_enc text,
  refresh_token_enc text,
  customer_id text NOT NULL DEFAULT '',
  login_customer_id text NOT NULL DEFAULT '',
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_social_apps (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  platform text NOT NULL,
  client_id text NOT NULL DEFAULT '',
  client_secret_enc text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, platform)
);

CREATE TABLE IF NOT EXISTS affiliate_social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  platform text NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL DEFAULT '',
  access_token_enc text NOT NULL,
  refresh_token_enc text,
  token_expires_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_social_accounts_uniq ON affiliate_social_accounts (tenant_id, platform, external_id);

CREATE TABLE IF NOT EXISTS affiliate_social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES affiliate_social_accounts(id) ON DELETE CASCADE,
  source_id uuid NOT NULL, -- affiliate_articles.id
  external_id text,
  title text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'published', -- published | error
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_social_posts_uniq ON affiliate_social_posts (account_id, source_id);
CREATE INDEX IF NOT EXISTS affiliate_social_posts_tenant_idx ON affiliate_social_posts (tenant_id, created_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_google_ads', 'affiliate_social_apps', 'affiliate_social_accounts', 'affiliate_social_posts'] LOOP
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
