-- AI ürün videosu üretimi (Fotoğraf & Video > "AI ile video oluştur"): senaryo → ses → görüntü → ffmpeg kurgu.
-- Ses/görüntü sağlayıcı anahtarları (ElevenLabs, Pixabay) hesabın diğer AI anahtarlarıyla aynı yerde, şifreli.
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS elevenlabs_key_enc text;
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS pixabay_key_enc text;

CREATE TABLE IF NOT EXISTS product_video_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'script',
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  script jsonb NOT NULL DEFAULT '{}'::jsonb,
  progress jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Ücretli üretilen varlıklar (AI klip/görsel) → yeniden render'da tekrar ödenmez. anahtar → /uploads/videos/assets/…
  cache jsonb NOT NULL DEFAULT '{}'::jsonb,
  cost_usd numeric(12,4) NOT NULL DEFAULT 0,
  output jsonb,
  error text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_video_jobs_status_check CHECK (status IN ('script','queued','rendering','done','failed','cancelled'))
);
CREATE INDEX IF NOT EXISTS product_video_jobs_msc_idx ON product_video_jobs (tenant_id, msc_id, created_at DESC);

ALTER TABLE product_video_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_video_jobs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON product_video_jobs;
CREATE POLICY tenant_isolation ON product_video_jobs
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON product_video_jobs TO velocity_app;
  END IF;
END $$;
