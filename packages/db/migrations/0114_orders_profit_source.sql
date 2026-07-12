-- Kâr kaynağı: 'msc' (satılacak ürün kartı) | 'pool' (bekleme havuzu eşleşmesi) | NULL (eşleşmedi).
-- Filtrede "havuz eşleşmelerini de say" anahtarını (varsayılan açık) besler.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "profit_source" text;
