-- Rakip Fiyat Takibi platformları (Akakçe; ileride pazaryerleri) + "rakip öne geçti" konum takibi. İdempotent.
-- scrape_targets.kind: 'site' (seçicili rakip site, eski davranış) | 'akakce' (fiyat karşılaştırma: bir sayfada çok satıcı).
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'site';
-- Platformdaki BİZİM mağaza adlarımız (virgülle; boşsa sitelerimizin alan adlarından tanınır).
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS our_sellers text;

-- Platform linkinin son okuması: tüm satıcılar (jsonb), bizim sıramız, satıcı sayısı, platformda görünen fiyatımız, birinci rakip.
-- last_price = bizim DIŞIMIZDAKİ en ucuz satıcı → otomatik fiyat motoru platformu sıradan bir rakip gibi görür.
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS offers jsonb;
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS our_rank integer;
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS seller_count integer;
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS our_platform_price numeric(14,4);
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS leader_name text;

-- Konum durumu: kart × kapsam ('sites' = tüm rakip siteler birlikte, ya da platform link id'si).
-- Önceki tura göre birincilik kaybı/kazancı buradan anlaşılır (bildirim yalnız geçişte).
CREATE TABLE IF NOT EXISTS competitor_positions (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  scope text NOT NULL,
  is_first boolean NOT NULL,
  rank integer,
  leader_name text,
  leader_price numeric(14,4),
  our_price numeric(14,4),
  changed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, msc_id, scope)
);
CREATE INDEX IF NOT EXISTS competitor_positions_lost_idx ON competitor_positions (tenant_id, is_first, changed_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['competitor_positions'] LOOP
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

ALTER TYPE scrape_event_kind ADD VALUE IF NOT EXISTS 'position_lost';
ALTER TYPE scrape_event_kind ADD VALUE IF NOT EXISTS 'position_won';
