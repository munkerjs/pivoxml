-- Panel v2 (yeni tasarım) platform teması: vurgu/buton/bağlantı rengi, üst çubuk/kenar menü/zemin, yazı tipi, köşe,
-- varsayılan yoğunluk/görünüm modu/arayüz. Boş nesne = varsayılan (mevcut görünüm aynen).
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS theme_v2 jsonb NOT NULL DEFAULT '{}'::jsonb;
