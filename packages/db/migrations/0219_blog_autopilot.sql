-- Blog Otopilotu: site başına haftada N blog yazısı; konu = ürünün Google'daki gerçek aramaları, yazı ürün sayfasına bağlanır.
-- Varsayılan KAPALI ve TASLAK. Yazı kaydı tekrar seçimi önler + panelde ilerleme. İdempotent.
CREATE TABLE IF NOT EXISTS blog_autopilots (
  channel_id uuid PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  posts_per_week integer NOT NULL DEFAULT 2,
  target_status text NOT NULL DEFAULT 'draft',
  length_key text NOT NULL DEFAULT 'normal',
  category_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_by uuid,
  last_run_day date,
  running_since timestamptz,
  last_note text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blog_autopilots_tenant_idx ON blog_autopilots (tenant_id);

CREATE TABLE IF NOT EXISTS blog_autopilot_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  msc_id uuid REFERENCES master_stock_cards(id) ON DELETE SET NULL,
  woo_id bigint,
  wp_post_id integer,
  title text NOT NULL,
  focus_keyword text,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blog_autopilot_posts_channel_idx ON blog_autopilot_posts (channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS blog_autopilot_posts_tenant_idx ON blog_autopilot_posts (tenant_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['blog_autopilots', 'blog_autopilot_posts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)$p$, t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app', t);
    END IF;
  END LOOP;
END $$;
