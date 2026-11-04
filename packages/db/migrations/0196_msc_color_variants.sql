-- Renk varyantları (2026-11-04): PivoXML'de ELLE kurulan renk grupları. Kart başına en çok bir kayıt (msc_id PK).
-- group_key = grubun kimliği (aynı gruptaki kartlar aynı uuid metnini taşır) ya da 'none' = "bu kartı renk eşleştirmesine katma"
-- (temanın addan otomatik eşleştirmesi bu kartı atlar). color = sitede görünecek renk adı, hex = isteğe bağlı kutucuk rengi.
-- Siteye Woo meta: _pm_color_group / _pm_color / _pm_color_hex (Pivomart ≥0.2.38). Kaydı olmayan kart = tema otomatik. İdempotent.
CREATE TABLE IF NOT EXISTS msc_color_variants (
  msc_id uuid PRIMARY KEY REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  group_key text NOT NULL,
  color text NOT NULL DEFAULT '',
  hex text,
  pos integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS msc_color_variants_group_idx ON msc_color_variants (tenant_id, group_key);

ALTER TABLE msc_color_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE msc_color_variants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON msc_color_variants;
CREATE POLICY tenant_isolation ON msc_color_variants
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON msc_color_variants TO velocity_app;
  END IF;
END $$;
