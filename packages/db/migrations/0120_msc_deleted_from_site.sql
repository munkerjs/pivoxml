-- Manuel Ürünler "Siteden Direkt Sil": ürünü hem sitede (WooCommerce çöp kutusu) hem yerelde çöpe atar.
-- Geri alınca yalnız bu bayrağı taşıyanlar sitede yeniden yayınlanır (normal çöp sitedeki ürüne dokunmaz).
ALTER TABLE "master_stock_cards" ADD COLUMN IF NOT EXISTS "deleted_from_site" boolean NOT NULL DEFAULT false;
