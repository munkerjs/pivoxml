-- Affiliate otomatik tazeleme: gece ürün verisini yeniden toplar ve yayındaki sitelerde günceller (opt-in, günlük sınır).
-- unavailable_since: Amazon'da ürün kalktı (404) ya da "şu anda mevcut değil" — tema uyarı gösterir.
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS auto_refresh boolean NOT NULL DEFAULT false;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_days integer NOT NULL DEFAULT 7;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_daily_limit integer NOT NULL DEFAULT 20;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_hour integer NOT NULL DEFAULT 5;
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS unavailable_since timestamptz;
