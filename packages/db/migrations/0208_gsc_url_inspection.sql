-- SEO > Dizin Durumu (PivoSEO url-inspection taşıması): ürün adresinin Google dizininde olup olmadığı. Yalnız resmi
-- Search Console URL Inspection API (webmasters.readonly; mülk başına günde 2000 / dakikada 600). Gösterim alan ürün zaten
-- dizindedir → yalnız gösterimsiz ürünler denetlenir (kotayı korur). İdempotent.
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS url text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_verdict text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_coverage text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_state text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_fetch text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_robots text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_last_crawl timestamptz;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_google_canonical text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_user_canonical text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_in_sitemap boolean;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_error text;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS idx_inspected_at timestamptz;
CREATE INDEX IF NOT EXISTS gsc_product_pages_inspect_idx ON gsc_product_pages (channel_id, idx_inspected_at NULLS FIRST);

ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_daily_cap integer NOT NULL DEFAULT 1000;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_day date;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_count integer NOT NULL DEFAULT 0;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_running_since timestamptz;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_error text;
ALTER TABLE gsc_sites ADD COLUMN IF NOT EXISTS inspect_error_at timestamptz;
