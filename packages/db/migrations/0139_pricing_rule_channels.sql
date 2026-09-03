-- Fiyat kuralı kapsamı artık ÇOKLU site: channel_ids uuid[] (boş dizi = tüm siteler).
-- Eski tek channel_id değerini geriye doldur; channel_id kolonu (nullable) geriye-uyum için kalır ama
-- artık okunmaz (yeni/güncellenen kurallar channel_id=null yazar, kapsam channel_ids'ten çözülür).
ALTER TABLE "pricing_rules" ADD COLUMN IF NOT EXISTS "channel_ids" uuid[] NOT NULL DEFAULT '{}';
UPDATE "pricing_rules" SET "channel_ids" = ARRAY["channel_id"]
  WHERE "channel_id" IS NOT NULL AND cardinality("channel_ids") = 0;
