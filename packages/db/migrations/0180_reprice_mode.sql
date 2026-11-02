-- Rakip otomatik fiyatı (reprice_price) nasıl uygulanır:
--   'ceiling' = "rakibin altına in" kuralı → kanal fiyatı min(reprice, baz+fiyat kuralları); hiçbir sitede fiyatı YÜKSELTMEZ.
--   'exact' / NULL = "rakibin üstünde dur" kuralı (ve eski kayıtlar) → reprice doğrudan kanal fiyatıdır.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS reprice_mode varchar(10);
