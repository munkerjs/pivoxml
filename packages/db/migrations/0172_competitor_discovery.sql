-- Rakip ürün keşfi: sitemap + robots.txt + llms.txt ile rakip ürün URL'lerini bulup yayındaki kartlarla eşleştirme önerileri;
-- sitemap lastmod ile değişiklik izleme (zamanı değişen takipli ürün hemen yeniden çekilir).
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS sitemap_url text;
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS discovery jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS sitemap_watch boolean NOT NULL DEFAULT false;
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS last_watch_at timestamptz;
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS sitemap_lastmod text;

CREATE TABLE IF NOT EXISTS competitor_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES scrape_targets(id) ON DELETE CASCADE,
  msc_id uuid NOT NULL REFERENCES master_stock_cards(id) ON DELETE CASCADE,
  url text NOT NULL,
  url_title text,
  method text NOT NULL,
  score numeric(5,3) NOT NULL DEFAULT 0,
  verdict text NOT NULL,
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  verified boolean NOT NULL DEFAULT false,
  page_name text,
  page_gtin text,
  page_brand text,
  page_price numeric(14,4),
  page_currency text,
  page_in_stock boolean,
  page_image text,
  ai_priority boolean NOT NULL DEFAULT false,
  lastmod text,
  status text NOT NULL DEFAULT 'suggested',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS competitor_suggestions_uniq ON competitor_suggestions (target_id, msc_id, url);
CREATE INDEX IF NOT EXISTS competitor_suggestions_tenant_idx ON competitor_suggestions (tenant_id, status);
