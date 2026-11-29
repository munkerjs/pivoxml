-- SEO: ürün başına son 28 günün Search Console özeti (eşitleme sonrası hesaplanır). Toplu SEO Editörü ve blog akışı ürünün
-- GERÇEK aranan kelimelerini buradan alır. İdempotent.
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS top_queries jsonb NOT NULL DEFAULT '[]'::jsonb; -- [{q, i, c, p}] gösterime göre ilk 15
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS impressions integer NOT NULL DEFAULT 0;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS clicks integer NOT NULL DEFAULT 0;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS position real;
ALTER TABLE gsc_product_pages ADD COLUMN IF NOT EXISTS stats_to date;
