-- Müşteriler: sitelerdeki üye hesapların özeti (son aktiflik, sepet). Eklenti ≥0.75.0 /customers/activity'den worker çeker.
-- Sipariş vermemiş üyeler ve sepet/aktiflik süzgeçleri bu tablodan. İdempotent.
CREATE TABLE IF NOT EXISTS site_customers (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  email text NOT NULL,              -- küçük harf
  wp_user_id integer,
  name text,
  phone text,
  registered_at timestamptz,
  last_active_at timestamptz,
  cart_count integer NOT NULL DEFAULT 0,
  cart_total numeric(14,2) NOT NULL DEFAULT 0,
  cart_updated_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, channel_id, email)
);
CREATE INDEX IF NOT EXISTS site_customers_email_idx ON site_customers (tenant_id, email);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['site_customers'] LOOP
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
