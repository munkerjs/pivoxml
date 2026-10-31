-- Uyumlu ürünler — yapay zeka eşleştirmesi. Kategori haritası (cihaz kategorisi → sarf/aksesuar kategorisi; AI önerir,
-- kullanıcı onaylar), cihaz başına son tarama (girdi özeti değişmedikçe AI'a tekrar sorulmaz) ve hesap ayarı/durumu.
-- Öneriler mevcut compat_groups/compat_group_items'a source='ai' olarak yazılır (0178).
CREATE TABLE IF NOT EXISTS compat_category_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_category text NOT NULL,
  supply_category text NOT NULL,
  kind_key text NOT NULL,
  label text NOT NULL,
  reverse_label text NOT NULL,
  status text NOT NULL DEFAULT 'suggested',
  source text NOT NULL DEFAULT 'ai',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS compat_category_map_uniq ON compat_category_map (tenant_id, device_category, supply_category);

CREATE TABLE IF NOT EXISTS compat_ai_scans (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  input_hash text NOT NULL,
  picks integer NOT NULL DEFAULT 0,
  error text,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, msc_id)
);

CREATE TABLE IF NOT EXISTS compat_ai_state (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_run_at timestamptz,
  last_stats jsonb NOT NULL DEFAULT '{}'::jsonb
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['compat_category_map','compat_ai_scans','compat_ai_state'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app;', t);
    END IF;
  END LOOP;
END $$;
