-- Ürün videoları (Fotoğraf & Video): YouTube bağlantısı ya da PivoXML'e yüklenen MP4/WebM dosyası.
-- Siteye Woo meta `_pm_videos` olarak gider (Pivomart "Videoyu İzle"); dosyalar eklentinin /videos/sideload ucuyla
-- sitenin medya kütüphanesine indirilir. videos_hash: bu yayına son gönderilen video listesinin özeti — liste
-- değişmedikçe yeniden gönderilmez.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS videos jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE msc_publications ADD COLUMN IF NOT EXISTS videos_hash text;
