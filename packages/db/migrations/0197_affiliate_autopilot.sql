-- Affiliate Otopilot (2026-11-08): "şu siteyi şu konuda yönet". Site başına tek otomasyon; plan (AI), çalışma kayıtları ve ürün adayları.
-- Akış apps/web/src/lib/affiliate/autopilotRun.ts; her ürün bağımsız ilerler, deploy keserse kaldığı yerden devam eder. İdempotent.
CREATE TABLE IF NOT EXISTS affiliate_autopilots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  topic text NOT NULL,
  marketplace text NOT NULL,
  lang text NOT NULL,
  status text NOT NULL DEFAULT 'active', -- active | paused | waiting (bütçe/kota, ay başında sürer) | auto_paused (hata)
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan jsonb,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  pause_reason text,
  last_error text,
  fail_streak integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  next_run_at timestamptz,
  started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_autopilots_channel_uniq ON affiliate_autopilots (tenant_id, channel_id);
CREATE INDEX IF NOT EXISTS affiliate_autopilots_due_idx ON affiliate_autopilots (next_run_at) WHERE status IN ('active', 'waiting');

CREATE TABLE IF NOT EXISTS affiliate_autopilot_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  autopilot_id uuid NOT NULL REFERENCES affiliate_autopilots(id) ON DELETE CASCADE,
  trigger text NOT NULL DEFAULT 'scheduled', -- scheduled | manual
  status text NOT NULL DEFAULT 'running', -- running | done | stopped | error | interrupted
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  credits integer NOT NULL DEFAULT 0,
  ai_calls integer NOT NULL DEFAULT 0,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  stop_reason text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS affiliate_autopilot_runs_idx ON affiliate_autopilot_runs (autopilot_id, started_at DESC);

CREATE TABLE IF NOT EXISTS affiliate_autopilot_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  autopilot_id uuid NOT NULL REFERENCES affiliate_autopilots(id) ON DELETE CASCADE,
  asin text NOT NULL,
  title text NOT NULL DEFAULT '',
  image text,
  source text NOT NULL DEFAULT '',
  score numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'candidate', -- candidate | approved | imported | verified | content | published | rejected | error
  error_from text,
  product_id uuid REFERENCES affiliate_products(id) ON DELETE SET NULL,
  niche jsonb NOT NULL DEFAULT '[]'::jsonb,
  preexisting boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  reject_reason text,
  last_error text,
  article_count integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_autopilot_items_uniq ON affiliate_autopilot_items (autopilot_id, asin);
CREATE INDEX IF NOT EXISTS affiliate_autopilot_items_status_idx ON affiliate_autopilot_items (autopilot_id, status, score DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['affiliate_autopilots', 'affiliate_autopilot_runs', 'affiliate_autopilot_items'] LOOP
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
