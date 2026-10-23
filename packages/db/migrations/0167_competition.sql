-- Rekabet Analizi: tedarikçi havuzunda aynı ürünü bulma (barkod / model kodu / isim + AI hakemi + kullanıcı kararı) ve
-- en uygun net maliyetli tedarikçiyi gösterme. Yalnız analiz — ürün kartlarına dokunmaz. Worker kuyruğu: competition-runs.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS competition_terms (
 feed_product_id uuid PRIMARY KEY REFERENCES feed_products(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 feed_id uuid NOT NULL,
 supplier_key uuid NOT NULL,                 -- tedarikçi (yoksa feed) — aynı tedarikçi içi kıyaslanmaz
 brand_norm text NOT NULL DEFAULT '',
 gtin_norm text NOT NULL DEFAULT '',
 norm_name text NOT NULL DEFAULT '',
 codes text[] NOT NULL DEFAULT '{}',
 nums jsonb NOT NULL DEFAULT '{}'::jsonb,
 colors text[] NOT NULL DEFAULT '{}',
 net_cost numeric(14,2),
 stock integer,
 src_hash text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS competition_terms_tenant_idx ON competition_terms(tenant_id);
CREATE INDEX IF NOT EXISTS competition_terms_gtin_idx ON competition_terms(tenant_id, gtin_norm) WHERE gtin_norm <> '';
CREATE INDEX IF NOT EXISTS competition_terms_codes_idx ON competition_terms USING gin (codes);
CREATE INDEX IF NOT EXISTS competition_terms_name_trgm_idx ON competition_terms USING gin (norm_name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS competition_links (
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 a_id uuid NOT NULL REFERENCES feed_products(id) ON DELETE CASCADE,
 b_id uuid NOT NULL REFERENCES feed_products(id) ON DELETE CASCADE,
 method text NOT NULL,                       -- gtin | model | name
 score numeric(5,3) NOT NULL DEFAULT 0,
 verdict text NOT NULL,                      -- accept | ai | reject (motorun kararı)
 status text NOT NULL DEFAULT 'auto',        -- auto | ai_yes | ai_no | confirmed | rejected
 reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
 ai_reason text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (a_id, b_id),
 CHECK (a_id < b_id)
);
CREATE INDEX IF NOT EXISTS competition_links_tenant_idx ON competition_links(tenant_id, status, verdict);
CREATE INDEX IF NOT EXISTS competition_links_b_idx ON competition_links(b_id);

CREATE TABLE IF NOT EXISTS competition_groups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 title text NOT NULL,
 brand text, category text, image text,
 supplier_count integer NOT NULL,
 member_count integer NOT NULL,
 min_cost numeric(14,2), min_cost_any numeric(14,2), avg_cost numeric(14,2), max_cost numeric(14,2),
 spread_pct numeric(9,2),
 best_feed_product_id uuid, best_supplier text,
 confidence text NOT NULL,                   -- gtin | model | name | ai | confirmed (gruptaki en zayıf kenar)
 mixed boolean NOT NULL DEFAULT false,
 msc_id uuid, current_cost numeric(14,2), current_supplier text, saving numeric(14,2),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS competition_groups_tenant_idx ON competition_groups(tenant_id, spread_pct DESC);

CREATE TABLE IF NOT EXISTS competition_group_members (
 group_id uuid NOT NULL REFERENCES competition_groups(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 feed_product_id uuid NOT NULL REFERENCES feed_products(id) ON DELETE CASCADE,
 supplier_key uuid NOT NULL,
 net_cost numeric(14,2),
 stock integer,
 is_best boolean NOT NULL DEFAULT false,
 PRIMARY KEY (group_id, feed_product_id)
);
CREATE INDEX IF NOT EXISTS competition_group_members_fp_idx ON competition_group_members(feed_product_id);

CREATE TABLE IF NOT EXISTS competition_state (
 tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 last_run_at timestamptz, last_full_at timestamptz,
 stats jsonb NOT NULL DEFAULT '{}'::jsonb
);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['competition_terms','competition_links','competition_groups','competition_group_members','competition_state'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
  EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);', t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
   EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app;', t);
  END IF;
 END LOOP;
END $$;
