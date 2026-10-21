-- Ürün bazlı "Ücretsiz Kargo": sepette bu ürün varsa siparişin kargosu 0 (Velocity eklentisi, _vst_free_shipping meta);
-- platform feedlerinde (Google/Meta/Akakçe) kargo ücreti 0 yazılır.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS free_shipping boolean NOT NULL DEFAULT false;
