-- Ürün bazında "Toplu & Kurumsal Sipariş" kartı (Pivomart ürün sayfası): göster/gizle/site ayarı + başlık, açıklama,
-- bağlantı, en az adet, WhatsApp mesajı. Woo meta _pm_bulk olarak siteye gider (tema ≥0.2.44).
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS bulk_order jsonb;
