-- Platform feed değişiklik günlüğü: her üretimde önceki çıktıyla karşılaştırılır; eklenen / kaldırılan /
-- fiyatı-stoğu-durumu değişen ürünler satır olarak yazılır (90 gün tutulur). snapshot_gz = son çıktının özeti.
ALTER TABLE platform_feeds ADD COLUMN IF NOT EXISTS snapshot_gz bytea;

CREATE TABLE IF NOT EXISTS platform_feed_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 feed_id uuid NOT NULL REFERENCES platform_feeds(id) ON DELETE CASCADE,
 item_id text NOT NULL,                       -- feed'deki kimlik (SKU, yoksa Woo id)
 woo_id bigint,
 title text NOT NULL DEFAULT '',
 kinds text[] NOT NULL,                       -- added | removed | price | stock | availability
 old_price numeric(14,2), new_price numeric(14,2),
 old_qty integer, new_qty integer,
 old_avail text, new_avail text,
 reason text,                                 -- kaldırılma nedeni (filtre/kural/siteden silindi)
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_feed_changes_feed_idx ON platform_feed_changes(feed_id, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_feed_changes_item_idx ON platform_feed_changes(feed_id, item_id);
CREATE INDEX IF NOT EXISTS platform_feed_changes_tenant_idx ON platform_feed_changes(tenant_id);

DO $$ BEGIN
 ALTER TABLE platform_feed_changes ENABLE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS tenant_isolation ON platform_feed_changes;
 CREATE POLICY tenant_isolation ON platform_feed_changes USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON platform_feed_changes TO velocity_app;
 END IF;
END $$;
