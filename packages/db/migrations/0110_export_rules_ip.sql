-- Dışa Aktar: ürün dahil etme kuralları + IP kısıtlaması + fiyat alanı iskonto (fields jsonb genişledi)
ALTER TABLE "export_feeds" ADD COLUMN IF NOT EXISTS "rules" jsonb;
ALTER TABLE "export_feeds" ADD COLUMN IF NOT EXISTS "allowed_ips" jsonb;
