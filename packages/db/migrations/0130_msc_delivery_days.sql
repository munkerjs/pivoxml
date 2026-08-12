-- Ürün-bazlı EK tahmini teslimat süresi (gün). Toplam teslimat = tedarikçi.avg_delivery_days + bu değer.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS delivery_days integer;
