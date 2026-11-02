-- Amazon ürün sayfasındaki "Müşteriler diyor ki / Customers say" AI özeti: genel özet + başlıklar (duygu, değinme sayısı,
-- başlık özeti, yorum alıntıları). İçerik üretiminin ana girdisi; tüm yorum sayfası oturum istediği için yorum metinlerini tamamlar.
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS review_insights jsonb;
