-- Mevcut stoklar için devreye alma anı alt sınırdır: tarihçe körlemesine düşülmez.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS manual_stock_started_at timestamptz NOT NULL DEFAULT (date_trunc('milliseconds', clock_timestamp()) + interval '1 millisecond');
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS manual_stock_started_at timestamptz NOT NULL DEFAULT (date_trunc('milliseconds', clock_timestamp()) + interval '1 millisecond');
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS manual_stock_exhausted_at timestamptz;
CREATE TABLE IF NOT EXISTS order_manual_stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  accounted_quantity integer NOT NULL DEFAULT 0 CHECK(accounted_quantity >= 0),
  msc_debited integer NOT NULL DEFAULT 0 CHECK(msc_debited >= 0),
  extra_debited integer NOT NULL DEFAULT 0 CHECK(extra_debited >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id, msc_id)
);
ALTER TABLE order_manual_stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_manual_stock_ledger FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE tablename='order_manual_stock_ledger' AND policyname='tenant_isolation') THEN
    CREATE POLICY tenant_isolation ON order_manual_stock_ledger
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true),'')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true),'')::uuid);
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON order_manual_stock_ledger TO velocity_app;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS order_manual_stock_tenant_idx ON order_manual_stock_ledger(tenant_id);
-- Sipariş hareketi hariç, elle yeni stok girişi veya kilit aç/kapa yeni sayım dönemi başlatır.
-- Stok DIŞI alan düzenlemeleri ve XML'in kilitli aynı değeri yazması dönemi değiştirmez.
CREATE OR REPLACE FUNCTION manual_stock_epoch_reset() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF current_setting('app.manual_stock_order_update', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'master_stock_cards' THEN
    IF NEW.stock IS DISTINCT FROM OLD.stock OR (NEW.feed_id IS NULL) IS DISTINCT FROM (OLD.feed_id IS NULL) OR
       (NEW.locked_fields @> '["stock"]'::jsonb) IS DISTINCT FROM (OLD.locked_fields @> '["stock"]'::jsonb) THEN
      NEW.manual_stock_started_at := date_trunc('milliseconds', clock_timestamp()) + interval '1 millisecond';
    END IF;
  ELSE
    IF NEW.manual_stock IS DISTINCT FROM OLD.manual_stock THEN
      NEW.manual_stock_started_at := date_trunc('milliseconds', clock_timestamp()) + interval '1 millisecond';
      NEW.manual_stock_exhausted_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS manual_stock_epoch ON master_stock_cards;
CREATE TRIGGER manual_stock_epoch BEFORE UPDATE OF stock, locked_fields, feed_id ON master_stock_cards FOR EACH ROW EXECUTE FUNCTION manual_stock_epoch_reset();
DROP TRIGGER IF EXISTS manual_stock_epoch ON msc_publications;
CREATE TRIGGER manual_stock_epoch BEFORE UPDATE OF manual_stock ON msc_publications FOR EACH ROW EXECUTE FUNCTION manual_stock_epoch_reset();
