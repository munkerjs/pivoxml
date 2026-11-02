-- Affiliate otomatik tazeleme: gece ürün verisini yeniden toplar ve yayındaki sitelerde günceller (opt-in, günlük sınır).
-- unavailable_since: Amazon'da ürün kalktı (404) ya da "şu anda mevcut değil" — tema uyarı gösterir.
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS auto_refresh boolean NOT NULL DEFAULT false;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_days integer NOT NULL DEFAULT 7;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_daily_limit integer NOT NULL DEFAULT 20;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS refresh_hour integer NOT NULL DEFAULT 5;
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS unavailable_since timestamptz;
-- data_updated_at: veri GERÇEKTEN tazelendiğinde (sitede "son güncelleme"); scraped_at = son DENEME (tazeleme sırası).
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS data_updated_at timestamptz;
UPDATE affiliate_products SET data_updated_at = scraped_at WHERE data_updated_at IS NULL AND scrape_status IN ('ok', 'partial');
