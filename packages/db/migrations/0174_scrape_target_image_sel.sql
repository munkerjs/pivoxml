-- Rakip site: ürün görseli seçicisi (CSS/XPath; src/data-src/srcset/content okunur). Boşsa JSON-LD / microdata / og:image.
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS image_sel text;
ALTER TABLE scrape_targets ADD COLUMN IF NOT EXISTS image_type selector_type NOT NULL DEFAULT 'css';
