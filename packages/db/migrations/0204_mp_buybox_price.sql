-- Trendyol buybox'a göre otomatik fiyat: yayın başına hesaplanan KDV dahil fiyat (NULL = normal panel fiyatı gider).
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS mp_auto_price numeric(12, 2);
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS mp_auto_price_at timestamptz;
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS mp_auto_note text;
