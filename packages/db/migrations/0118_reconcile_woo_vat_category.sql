-- Reconcile: site (Woo) ürününün KDV oranı + birleşik kategorisi.
-- Devralmada (adoptSiteOnlyAsManual) per-ürün KDV/kategori kullanılır; KDV boş gelmesin ki
-- KDV-dahil site fiyatından ham liste fiyatı doğru ayrılabilsin.
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "woo_vat" numeric(6, 2);
ALTER TABLE "channel_reconcile_items" ADD COLUMN IF NOT EXISTS "woo_category" text;
