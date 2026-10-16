-- Ek AI sağlayıcı bağlantıları (OpenAI uyumlu: OpenRouter, Groq, Cerebras, xAI Grok, DeepSeek, Mistral, OpenCode Zen,
-- GitHub Models, özel) + görev grubuna göre sıralı model yönlendirmesi (ücretsiz önce, kota dolunca sıradakine geç).
CREATE TABLE IF NOT EXISTS tenant_ai_connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 preset text NOT NULL,                              -- openrouter | groq | cerebras | xai | deepseek | mistral | opencode | github | custom
 label text NOT NULL,
 base_url text NOT NULL,                            -- OpenAI uyumlu kök (…/v1)
 api_key_enc text,                                  -- şifreli; istemciye dönmez
 models jsonb NOT NULL DEFAULT '[]'::jsonb,         -- [{ id, label, inputUsd, outputUsd }] (0/0 = ücretsiz)
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_ai_connections_tenant_idx ON tenant_ai_connections(tenant_id);

-- { seo: [{ ref, model }], content: [...], assistant: [...], analysis: [...] }  ref = 'builtin:<ai_models.id>' | '<bağlantı id>'
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS routing jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
 ALTER TABLE tenant_ai_connections ENABLE ROW LEVEL SECURITY;
 ALTER TABLE tenant_ai_connections FORCE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS tenant_isolation ON tenant_ai_connections;
 CREATE POLICY tenant_isolation ON tenant_ai_connections USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_ai_connections TO velocity_app;
 END IF;
END $$;
