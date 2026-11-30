-- Ürün kişiselleştirme (isim yazılı kalemlik vb.): kart başına alan listesi (metin/seçim/renk/onay/görsel/dosya).
-- Woo meta _vst_personalization olarak siteye gider; eklenti ≥0.77.0 ürün sayfasında çizer.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS personalization jsonb;
