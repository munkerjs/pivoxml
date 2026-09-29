CREATE TABLE IF NOT EXISTS assistant_conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, title text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 UNIQUE(tenant_id,user_id,id)
);
ALTER TABLE assistant_conversations ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE TABLE IF NOT EXISTS assistant_turns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, conversation_id uuid NOT NULL, request_id uuid NOT NULL,
 question text NOT NULL, answer text, status text NOT NULL DEFAULT 'running' CHECK(status IN ('running','completed','error')),
 lease_id uuid NOT NULL, lease_until timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 1,
 sources jsonb NOT NULL DEFAULT '[]', input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0,
 cost_usd numeric(20,10) NOT NULL DEFAULT 0, cost_known boolean NOT NULL DEFAULT true, observed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,user_id,request_id),
 FOREIGN KEY(tenant_id,user_id,conversation_id) REFERENCES assistant_conversations(tenant_id,user_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS assistant_conversations_owner_idx ON assistant_conversations(tenant_id,user_id,updated_at);
CREATE INDEX IF NOT EXISTS assistant_turns_thread_idx ON assistant_turns(tenant_id,user_id,conversation_id,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS assistant_turns_scope_idx ON assistant_turns(tenant_id,user_id,id);
CREATE TABLE IF NOT EXISTS assistant_ai_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, turn_id uuid NOT NULL, lease_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,user_id,turn_id) REFERENCES assistant_turns(tenant_id,user_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS assistant_ai_calls_tenant_created_idx ON assistant_ai_calls(tenant_id,created_at);
CREATE INDEX IF NOT EXISTS assistant_ai_calls_attempt_idx ON assistant_ai_calls(turn_id,lease_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['assistant_conversations','assistant_turns','assistant_ai_calls'] LOOP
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
