-- Alan eşleştirmelerine "Metin Sil" (ör. ürün adındaki "- Ücretsiz Sevk" sonekini temizleme)
ALTER TABLE "feed_field_mappings" ADD COLUMN IF NOT EXISTS "strip_text" text;
