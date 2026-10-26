-- Rakip Fiyat Takibi > Siparişler: sipariş geldiğinde kartta otomatik fiyat (repricing) etkin miydi? Sipariş ilk kez
-- içeri alınırken (yalnız son 6 saatte verilmiş siparişlerde) kartın reprice fiyatı + kuralı kaleme DONDURULUR;
-- sonraki senkronlarda kalem yeniden yazılsa da taşınır.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS reprice_price numeric(14, 4);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS reprice_rule_id uuid;
CREATE INDEX IF NOT EXISTS order_items_repriced_idx ON order_items (tenant_id) WHERE reprice_price IS NOT NULL;
