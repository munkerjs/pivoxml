-- 3D Baskı Avcısı (Pazarlama): satılan ürünlerden "bunu alan şunu da alır" tamamlayıcı baskı fikirleri.
-- Fikir = AI önerisi (kaynak kart(lar) + baskı tahmini + arama kelimeleri + kendi tasarım tarifi) → kullanıcı kararı →
-- "Baskılı Ürün Ekle" ile kart → kaynak karta uyumlu ürün. Ayarlar (filament/elektrik/marj) tenants.settings.printHunter. İdempotent.
CREATE TABLE IF NOT EXISTS print_hunter_ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_msc_ids uuid[] NOT NULL DEFAULT '{}',
  title text NOT NULL,
  status text NOT NULL DEFAULT 'new',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_url text,
  created_msc_id uuid REFERENCES master_stock_cards(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS print_hunter_ideas_tenant_idx ON print_hunter_ideas (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS print_hunter_ideas_sources_idx ON print_hunter_ideas USING gin (source_msc_ids);

DO $$
BEGIN
  ALTER TABLE print_hunter_ideas ENABLE ROW LEVEL SECURITY;
  ALTER TABLE print_hunter_ideas FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS tenant_isolation ON print_hunter_ideas;
  CREATE POLICY tenant_isolation ON print_hunter_ideas
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON print_hunter_ideas TO velocity_app;
  END IF;
END $$;
