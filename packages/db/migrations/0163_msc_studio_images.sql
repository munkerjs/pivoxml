-- Görsel Stüdyosu geçmişi: ürüne ait üretilen görseller (standartlaştırma + ileride AI). Galeriden "Ürüne ekle" ile
-- kullanılır; dosyalar /uploads/studio/<tenant>/ altında (yeniden yazılmaz — her sonuç yeni dosya).
CREATE TABLE IF NOT EXISTS msc_studio_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
 kind text NOT NULL DEFAULT 'standard',             -- standard | ai
 source_url text,                                   -- işlenen kaynak görsel
 url text NOT NULL,                                 -- /uploads/studio/<tenant>/<ad>
 width integer, height integer, bytes integer,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,        -- ölçü/doluluk/hiza/format… (AI'da prompt/kalıp)
 provider text, model text, cost_usd numeric(10,4), -- AI üretiminde
 applied_at timestamptz,                            -- ürüne eklendiği an
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS msc_studio_images_msc_idx ON msc_studio_images(tenant_id, msc_id, created_at DESC);

-- Hesap düzeyi stüdyo varsayılanları (ölçü, doluluk, hiza, format, kalite…).
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS image_studio jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
 ALTER TABLE msc_studio_images ENABLE ROW LEVEL SECURITY;
 ALTER TABLE msc_studio_images FORCE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS tenant_isolation ON msc_studio_images;
 CREATE POLICY tenant_isolation ON msc_studio_images USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON msc_studio_images TO velocity_app;
 END IF;
END $$;
