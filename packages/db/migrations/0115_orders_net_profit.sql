-- Net kâr bileşenleri: pazaryeri komisyonu + tahmini kargo (bizim taşıdığımız).
-- profit_total artık NET (brüt marj − komisyon − kargo); bileşenler ayrı saklanır (detay kırılımı).
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "commission_total" numeric(14,2);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "shipping_cost" numeric(14,2);
