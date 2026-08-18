-- Hesap ayarı "Otomatik İşleme Alma": otomatik havuzdan çevrilen kartları işaretle (kapatınca geri-alma için).
ALTER TABLE "master_stock_cards" ADD COLUMN IF NOT EXISTS "auto_stock" boolean NOT NULL DEFAULT false;
