CREATE TABLE IF NOT EXISTS growth_sites (
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
 settings jsonb NOT NULL DEFAULT '{}', next_run_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(tenant_id,channel_id)
);
CREATE TABLE IF NOT EXISTS growth_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, channel_id uuid NOT NULL,
 purpose text NOT NULL DEFAULT 'analysis', status text NOT NULL DEFAULT 'running',
 lease_id uuid NOT NULL DEFAULT gen_random_uuid(), lease_until timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 snapshot jsonb, report text NOT NULL DEFAULT '', error text,
 reserved_usd numeric(20,10) NOT NULL DEFAULT 0 CHECK(reserved_usd>=0), cost_usd numeric(20,10),
 input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,channel_id) REFERENCES growth_sites(tenant_id,channel_id) ON DELETE CASCADE,
 UNIQUE(tenant_id,channel_id,id)
);
CREATE INDEX IF NOT EXISTS growth_runs_month_idx ON growth_runs(tenant_id,channel_id,created_at);
CREATE TABLE IF NOT EXISTS growth_proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, channel_id uuid NOT NULL,
 run_id uuid NOT NULL, title text NOT NULL, rationale text NOT NULL, placement_advice text NOT NULL,
 status text NOT NULL DEFAULT 'draft', revision integer NOT NULL DEFAULT 1, spec jsonb NOT NULL, baseline jsonb, result jsonb, stats jsonb,
 shortcode text, error text, applied_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,channel_id,run_id) REFERENCES growth_runs(tenant_id,channel_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS growth_proposals_site_idx ON growth_proposals(tenant_id,channel_id,created_at);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['growth_sites','growth_runs','growth_proposals'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE tablename=t AND policyname='tenant_isolation') THEN
   EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'',true),'''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'',true),'''')::uuid)',t);
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO velocity_app',t);
  END IF;
 END LOOP;
END $$;
