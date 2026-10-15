-- Geçici toplu değişiklik (Yayınlanan Ürünler): koşula uyan kartlarda alan(lar)ı geçici olarak değiştirir
-- (ör. adet artışı/ağırlık → 1), eski değerleri ürün bazında saklar, alanı kilitler (XML ezmesin); "Geri Al" ile
-- eski değerler geri yazılır.
CREATE TABLE IF NOT EXISTS msc_temp_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name text NOT NULL,
 scope jsonb NOT NULL DEFAULT '{}'::jsonb,       -- { logic, conditions[], channelId }
 updates jsonb NOT NULL DEFAULT '[]'::jsonb,     -- [{ field, value }]
 status text NOT NULL DEFAULT 'active',          -- active | reverted
 product_count integer NOT NULL DEFAULT 0,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
 reverted_by uuid, reverted_at timestamptz,
 revert_stats jsonb
);
CREATE INDEX IF NOT EXISTS msc_temp_changes_tenant_idx ON msc_temp_changes(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS msc_temp_change_items (
 change_id uuid NOT NULL REFERENCES msc_temp_changes(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
 field text NOT NULL,                 -- orderIncrement | weight
 old_value text, new_value text,
 was_locked boolean NOT NULL DEFAULT false,  -- alan değişiklikten önce zaten kilitli miydi (geri alırken kilidi koru)
 reverted_at timestamptz,
 revert_note text,                    -- geri alınmadıysa nedeni (ör. sonradan elle değiştirilmiş)
 PRIMARY KEY (change_id, msc_id, field)
);
CREATE INDEX IF NOT EXISTS msc_temp_change_items_msc_idx ON msc_temp_change_items(msc_id, field) WHERE reverted_at IS NULL;
CREATE INDEX IF NOT EXISTS msc_temp_change_items_tenant_idx ON msc_temp_change_items(tenant_id);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['msc_temp_changes','msc_temp_change_items'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
 EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)',t);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app',t);
 END IF;
 END LOOP;
END $$;
