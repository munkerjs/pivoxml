-- Yayındaki ürün bildirimleri (worker 15 dk): son kontrolden beri yazılan fiyat/stok geçmişini zaman aralığıyla
-- okur + her ürünün aralık ÖNCESİ son stoğunu bulur. Yalnız product_id indexiyle 1 günlük aralık 17 sn sürüyordu
-- (468 MB tablo); bu iki indexle ~0,8 sn (prod'da BEGIN … ROLLBACK ile ölçüldü).
CREATE INDEX IF NOT EXISTS feed_product_history_recorded_idx ON feed_product_history (recorded_at);
CREATE INDEX IF NOT EXISTS feed_product_history_product_recorded_idx ON feed_product_history (product_id, recorded_at);
