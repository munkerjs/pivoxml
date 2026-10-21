-- AI ürün görseli sağlayıcı anahtarları — şifreli, istemciye dönmez.
-- fal.ai: üretim/düzenleme modelleri + arka plan silme · Ideogram: üretim, arka plan değiştirme, yazı.
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS fal_key_enc text;
ALTER TABLE tenant_ai_settings ADD COLUMN IF NOT EXISTS ideogram_key_enc text;
