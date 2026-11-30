-- Baskılı ürün (2026-11-30): "Baskılı Ürün Ekle" ile açılan manuel kartın kaynak 3D modeli. Lisans izlenebilirliği +
-- siparişler ekranında "Baskılı" rozeti (dolu = baskılı ürün). Yalnız panelde kalır, siteye GİTMEZ. İdempotent.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS print_source jsonb;
