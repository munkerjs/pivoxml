CREATE TABLE IF NOT EXISTS excel_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name text NOT NULL,supplier_id uuid,channel_id uuid NOT NULL REFERENCES channels(id),settings jsonb NOT NULL,version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS excel_imports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,profile_id uuid NOT NULL REFERENCES excel_profiles(id),
 file_name text NOT NULL,hash text NOT NULL,state text NOT NULL DEFAULT 'draft',file_date timestamptz NOT NULL,data jsonb NOT NULL,preview jsonb,profile_version integer NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),approved_at timestamptz,
 UNIQUE(profile_id,hash)
);
CREATE TABLE IF NOT EXISTS excel_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,profile_id uuid NOT NULL REFERENCES excel_profiles(id),msc_id uuid NOT NULL REFERENCES master_stock_cards(id),channel_id uuid NOT NULL REFERENCES channels(id),import_id uuid NOT NULL REFERENCES excel_imports(id),
 source_key text NOT NULL,state text NOT NULL DEFAULT 'active',reason text,source_stock integer NOT NULL CHECK(source_stock>=0),safety_stock integer NOT NULL CHECK(safety_stock>=0),quota integer NOT NULL CHECK(quota>=0),consumed integer NOT NULL DEFAULT 0 CHECK(consumed>=0),baseline_consumed integer NOT NULL DEFAULT 0,cost numeric(18,6) NOT NULL CHECK(cost>=0),vat numeric(6,3) NOT NULL CHECK(vat>=0),currency text NOT NULL,minimum integer NOT NULL DEFAULT 1 CHECK(minimum>0),snapshot_at timestamptz NOT NULL DEFAULT now(),ended_at timestamptz,pricing jsonb NOT NULL,expires_at timestamptz NOT NULL,started_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(profile_id,msc_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS excel_offer_live_channel_product ON excel_offers(channel_id,msc_id) WHERE state IN ('active','confirmation');
CREATE INDEX IF NOT EXISTS excel_offer_tenant_product ON excel_offers(tenant_id,msc_id);
CREATE TABLE IF NOT EXISTS excel_matches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,profile_id uuid NOT NULL REFERENCES excel_profiles(id),source_key text NOT NULL,msc_id uuid NOT NULL REFERENCES master_stock_cards(id),UNIQUE(profile_id,source_key)
);
CREATE TABLE IF NOT EXISTS excel_order_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,offer_id uuid NOT NULL REFERENCES excel_offers(id),quantity integer NOT NULL CHECK(quantity>=0),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,offer_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['excel_profiles','excel_imports','excel_offers','excel_matches','excel_order_ledger'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
 EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)',t);
 -- Rol, temiz kurulumda rls/0000_rls.sql ile migration'lardan SONRA oluşur → koşullu (diğer migration'larla aynı).
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app',t);
 END IF;
 END LOOP;
END $$;

ALTER TABLE excel_offers ADD COLUMN IF NOT EXISTS snapshot_at timestamptz;
ALTER TABLE excel_offers ADD COLUMN IF NOT EXISTS ended_at timestamptz;
UPDATE excel_offers o SET snapshot_at=i.file_date FROM excel_imports i WHERE o.import_id=i.id AND o.snapshot_at IS NULL;
ALTER TABLE excel_offers ALTER COLUMN snapshot_at SET DEFAULT now();
ALTER TABLE excel_offers ALTER COLUMN snapshot_at SET NOT NULL;
UPDATE excel_offers SET ended_at=updated_at WHERE state IN ('ended','exhausted') AND ended_at IS NULL;
