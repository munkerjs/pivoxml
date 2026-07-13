-- Yayın (msc_publications) için son gönderilen fiyat/stok. Otomatik feed senkronunda
-- yalnız DEĞİŞEN ürün siteye push edilir (aynıysa atlanır) → siteyi her turda dövmez,
-- 5 dk cap'e takılmaz, hep tam tamamlanır. Manuel "Yayındakileri Senkronla" yine hepsini zorlar.
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "last_synced_price" numeric(12, 2);
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "last_synced_stock" integer;
