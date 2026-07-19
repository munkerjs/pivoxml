-- İçerik senkron kuyruğu: XML'de KİLİTSİZ içerik alanı (ad/açıklama/meta/ağırlık/görsel) değişince
-- yayın pending_at + pending_fields ile işaretlenir; hızlı senkron fiyat/stok PUT'una bu alanları da
-- ekler. Kilitli Alanlar sözleşmesi: kilitliyse propagate MSC'ye yazmaz → diff'e düşmez → buraya
-- hiç gelmez. pending_fields: bekleyen içerik alan adları (updateFields anahtarlarıyla), mark'ta
-- birleştirilir (merge), CAS'li temizlemede pending_at ile birlikte sıfırlanır.
alter table msc_publications add column if not exists pending_fields jsonb;
