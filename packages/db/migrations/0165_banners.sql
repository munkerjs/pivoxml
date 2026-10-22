-- Banner Yönetimi: site bazlı tasarım dili şablonları + şablondan AI ile üretilen banner galerisi.
CREATE TABLE IF NOT EXISTS banner_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 channel_id uuid REFERENCES channels(id) ON DELETE SET NULL,
 name text NOT NULL,
 width integer NOT NULL DEFAULT 1920,
 height integer NOT NULL DEFAULT 1080,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,        -- referans görseller, stil rehberi, palet, tipografi, yerleşim, sahne, model…
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS banner_templates_tenant_idx ON banner_templates(tenant_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS banners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 template_id uuid NOT NULL REFERENCES banner_templates(id) ON DELETE CASCADE,
 msc_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
 copy jsonb NOT NULL DEFAULT '{}'::jsonb,            -- banner metinleri (üst etiket, başlık, alt metin, özellikler…)
 direction text,                                    -- kullanıcının görsel yönü
 prompt text,                                       -- modele giden tam istem
 url text NOT NULL,
 width integer, height integer,
 model text, cost_usd numeric(10,4),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS banners_template_idx ON banners(tenant_id, template_id, created_at DESC);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['banner_templates', 'banners'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
  EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);', t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
   EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app;', t);
  END IF;
 END LOOP;
END $$;
