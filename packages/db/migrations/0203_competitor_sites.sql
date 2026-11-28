-- Rakip Fiyat Takibi site bazlı (2026-11-28): rakip linki bir ya da birkaç mağaza sitesine bağlanır (boş = tüm siteler);
-- otomatik fiyat site başına hesaplanır ve karta site site yazılır (reprice_by_channel: {"<channel id>": {"price": n, "mode": "ceiling"|"exact"}}).
-- reprice_by_channel NULL ise eski tek reprice_price tüm sitelere uygulanır (geçiş: ilk yeniden hesaplamada site bazlıya döner).
-- İki kolon da sabit varsayılanlı/nullable → tablo yeniden yazılmaz; kilit kısa sürer.
SET lock_timeout = '15s';
ALTER TABLE competitor_links ADD COLUMN IF NOT EXISTS channel_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS reprice_by_channel jsonb;
-- Eski "tüm rakip siteler" konum kapsamı yerini site başına 'site:<channel id>' kapsamına bırakır (ilk değerlendirme bildirim üretmez).
DELETE FROM competitor_positions WHERE scope = 'sites';
RESET lock_timeout;
