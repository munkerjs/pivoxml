CREATE TABLE IF NOT EXISTS seo_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name text NOT NULL, version integer NOT NULL DEFAULT 1, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','running','paused','budget_paused','cancelled','completed')),
 config jsonb NOT NULL, selection jsonb NOT NULL, approved_by uuid, approved_at timestamptz,
 known_cost_usd numeric(20,10) NOT NULL DEFAULT 0 CHECK(known_cost_usd>=0), reserved_cost_usd numeric(20,10) NOT NULL DEFAULT 0 CHECK(reserved_cost_usd>=0), pause_reason text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS seo_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 plan_id uuid NOT NULL, msc_id uuid NOT NULL, snapshot jsonb NOT NULL, stage text NOT NULL DEFAULT 'pending' CHECK(stage IN ('pending','analysis','generation','validation','save','sync','verify','completed','failed','skipped','review','unknown')),
 analysis text, generated jsonb, target_results jsonb NOT NULL DEFAULT '[]', attempts integer NOT NULL DEFAULT 0, error text,
 due_at timestamptz NOT NULL, scheduled_at timestamptz NOT NULL, lease_token uuid, lease_until timestamptz, started_at timestamptz, finished_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(plan_id,msc_id), UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,plan_id) REFERENCES seo_plans(tenant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS seo_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,plan_id uuid NOT NULL,item_id uuid NOT NULL,
 key text NOT NULL,stage text NOT NULL CHECK(stage IN ('analysis','generation')),status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','settled','unknown')),
 reserved_usd numeric(20,10) NOT NULL CHECK(reserved_usd>=0),actual_usd numeric(20,10) CHECK(actual_usd>=0),input_tokens integer CHECK(input_tokens>=0),output_tokens integer CHECK(output_tokens>=0),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(plan_id,key),FOREIGN KEY(tenant_id,plan_id) REFERENCES seo_plans(tenant_id,id) ON DELETE CASCADE,FOREIGN KEY(tenant_id,item_id) REFERENCES seo_items(tenant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS seo_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,name text NOT NULL,kind text NOT NULL CHECK(kind IN ('filter','prompt')),value jsonb NOT NULL,version integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seo_plans_tenant_idx ON seo_plans(tenant_id,created_at);
CREATE INDEX IF NOT EXISTS seo_items_plan_idx ON seo_items(tenant_id,plan_id);
CREATE INDEX IF NOT EXISTS seo_items_due_idx ON seo_items(stage,due_at);
CREATE INDEX IF NOT EXISTS seo_items_msc_idx ON seo_items(tenant_id,msc_id);
CREATE INDEX IF NOT EXISTS seo_calls_item_idx ON seo_calls(tenant_id,item_id);
CREATE INDEX IF NOT EXISTS seo_templates_tenant_idx ON seo_templates(tenant_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['seo_plans','seo_items','seo_calls','seo_templates'] LOOP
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
