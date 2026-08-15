-- Fiyat Denetimi: karışık-format tespiti + para-birimi/ürün bazlı sayı biçimi override.
-- price_raw: ham (parse ÖNCESİ) fiyat metni — denetimde ham→çözülmüş göstermek ve feed'i baştan
--   çalıştırmadan yeniden hesap yapmak için. Eski satırlarda NULL kalır (sonraki ingest doldurur).
ALTER TABLE "feed_products" ADD COLUMN IF NOT EXISTS "price_raw" text;
-- number_format: ÜRÜN-bazlı sayı biçimi override (nadir aykırılıklar için "kaçış kapısı"). NULL = override yok.
--   INGEST bu kolonu EZMEZ (upsert set'inde yok) → kullanıcının manuel seçimi feed yeniden çalışsa da korunur.
ALTER TABLE "feed_products" ADD COLUMN IF NOT EXISTS "number_format" text;
-- number_format_by_currency: feed'de PARA BİRİMİ bazlı biçim override ({"USD":"dot","TRY":"comma"}).
--   Çözüm önceliği: ürün override > para-birimi override > feed.number_format.
ALTER TABLE "supplier_feeds" ADD COLUMN IF NOT EXISTS "number_format_by_currency" jsonb NOT NULL DEFAULT '{}'::jsonb;
