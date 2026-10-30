-- Uyumlu ürünler: cihaz (yazıcı / etiket makinesi / laminasyon makinesi / tahta kalemi) ↔ sarf (toner, etiket, film, mürekkep)
-- ilişkileri. Motor öneri üretir (source=auto), kullanıcı grup ve kalem bazında onaylar; onaylananlar siteye Pivomart'ın
-- `_pm_related` ürün metası olarak yazılır (anchor ürünün sayfasında grup; tema ters yönü kendisi gösterir).
CREATE TABLE IF NOT EXISTS compat_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  anchor_msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  kind text NOT NULL,
  label text NOT NULL,
  reverse_label text NOT NULL,
  status text NOT NULL DEFAULT 'suggested',
  source text NOT NULL DEFAULT 'auto',
  decided_at timestamptz,
  decided_by uuid,
  pushed_at timestamptz,
  push_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS compat_groups_uniq ON compat_groups (tenant_id, anchor_msc_id, kind);
CREATE INDEX IF NOT EXISTS compat_groups_status_idx ON compat_groups (tenant_id, status);

CREATE TABLE IF NOT EXISTS compat_group_items (
  group_id uuid NOT NULL REFERENCES compat_groups(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  target_msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'suggested',
  source text NOT NULL DEFAULT 'auto',
  score integer NOT NULL DEFAULT 0,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, target_msc_id)
);
CREATE INDEX IF NOT EXISTS compat_group_items_target_idx ON compat_group_items (tenant_id, target_msc_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['compat_groups','compat_group_items'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app;', t);
    END IF;
  END LOOP;
END $$;
