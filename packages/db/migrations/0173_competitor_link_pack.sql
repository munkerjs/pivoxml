-- Rakip fiyat takibi birim fiyat kıyası: rakip ürün adı (sayfadan / öneriden) ve paket adedi ("50 Li"). Kıyas ve otomatik
-- fiyatlama rakip fiyatını bizim paket ölçeğine çevirir (adet fiyatı × bizim paket adedi).
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS comp_name text;
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS comp_pack integer;
