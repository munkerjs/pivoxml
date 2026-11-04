-- Trend Ürün Keşfi — kayıtlı aramalar (2026-11-04): kullanıcının adlandırdığı keşif ayarı (mod, ülke, kelime/kategori, liste,
-- Amazon sıralaması, sayfa sayısı + süzgeçler) params jsonb'de; şema apps/web/src/lib/affiliate/trends.ts (SavedTrendSearch).
-- Arama sonuçlarının kendisi saklanmaz (önbellek affiliate_trend_snapshots'ta, list = 'search'). İdempotent.
CREATE TABLE IF NOT EXISTS affiliate_trend_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_trend_searches_name_uniq ON affiliate_trend_searches (tenant_id, name);

ALTER TABLE affiliate_trend_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_trend_searches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_trend_searches;
CREATE POLICY tenant_isolation ON affiliate_trend_searches
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_trend_searches TO velocity_app;
  END IF;
END $$;
