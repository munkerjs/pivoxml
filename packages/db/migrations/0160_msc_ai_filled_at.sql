-- Ürün içeriği en son ne zaman "AI ile Doldur" ile üretildi (ürün detayı kaydı ya da listeden tek tık). Liste SEO sütununda
-- AI rozeti yalnız hiç doldurulmamış ürünlerde görünür. Nullable, varsayılansız → büyük tabloda anında eklenir.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS ai_filled_at timestamptz;
