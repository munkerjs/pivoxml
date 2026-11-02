-- Affiliate AI içerikleri: ürün × dil × tür (page = site ürün sayfası paketi, youtube = video paketi). data jsonb şeması
-- apps/web/src/lib/affiliate/content.ts'te; edited = kullanıcı elle düzeltti (yeniden üretim uyarır).
CREATE TABLE IF NOT EXISTS affiliate_contents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES affiliate_products(id) ON DELETE CASCADE,
  lang text NOT NULL,
  kind text NOT NULL,
  data jsonb NOT NULL,
  model text,
  edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_contents_uniq ON affiliate_contents (product_id, lang, kind);
CREATE INDEX IF NOT EXISTS affiliate_contents_tenant_idx ON affiliate_contents (tenant_id, product_id);

ALTER TABLE affiliate_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_contents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_contents;
CREATE POLICY tenant_isolation ON affiliate_contents
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_contents TO velocity_app;
  END IF;
END $$;
