-- Trend Ürün Keşfi: Amazon liste sayfası anlık görüntüleri (Çok Satanlar / Yükselenler / Yeni Çıkanlar × ülke × kategori).
-- Hem önbellek (aynı liste 6 saat içinde yeniden çekilmez → scrape kredisi harcanmaz) hem geçmiş ("listeye yeni giren"
-- = ~1 hafta önceki görüntüde olmayan ürün). Eski görüntüler uygulama tarafında budanır (liste başına son 30).
CREATE TABLE IF NOT EXISTS affiliate_trend_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  marketplace text NOT NULL,
  list text NOT NULL,
  category text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  departments jsonb NOT NULL DEFAULT '[]'::jsonb,
  via text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_trend_snapshots_key_idx
  ON affiliate_trend_snapshots (tenant_id, marketplace, list, category, fetched_at DESC);

ALTER TABLE affiliate_trend_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_trend_snapshots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_trend_snapshots;
CREATE POLICY tenant_isolation ON affiliate_trend_snapshots
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_trend_snapshots TO velocity_app;
  END IF;
END $$;
