-- Feed-BAZLI sayı biçimi (ondalık ayırıcı). Feed'ler ayracı ÇELİŞKİLİ kullanır:
-- bir feed'de "25,555" = 25555 (virgül binlik), başkasında "556,2480" = 556.248 (virgül ondalık).
-- Aynı string zıt anlam → tek global heuristik ikisine çalışmaz. Bu ayar numStrOrNull'a
-- feed-özel geçirilir: 'auto' = mevcut sezgisel, 'comma' = virgül ondalık, 'dot' = nokta ondalık.
ALTER TABLE "supplier_feeds" ADD COLUMN IF NOT EXISTS "number_format" text NOT NULL DEFAULT 'auto';
