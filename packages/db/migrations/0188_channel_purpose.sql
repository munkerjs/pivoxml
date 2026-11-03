-- Site türü: 'store' (e-ticaret, PivoXML ana sistemi) | 'affiliate' (yalnız Affiliate Marketing).
-- Affiliate siteleri ürün yayını/senkron/sipariş/feed listelerinde görünmez; e-ticaret siteleri de affiliate tarafında.
ALTER TABLE channels ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'store';
DO $$ BEGIN
  ALTER TABLE channels ADD CONSTRAINT channels_purpose_check CHECK (purpose IN ('store', 'affiliate'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS channels_tenant_purpose_idx ON channels (tenant_id, purpose);
