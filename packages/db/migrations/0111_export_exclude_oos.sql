-- Dışa Aktar: stokta olmayanları XML'e dahil etme anahtarı (varsayılan açık)
ALTER TABLE "export_feeds" ADD COLUMN IF NOT EXISTS "exclude_out_of_stock" boolean NOT NULL DEFAULT true;
