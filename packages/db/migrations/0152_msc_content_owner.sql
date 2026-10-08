-- Ürün içeriğinin (ad/açıklama/meta) sahibi: NULL = site ayarı (varsayılan pivoxml), 'pivoxml' | 'pivoseo'.
-- Tüm sitelerde geçerli; PivoSEO kurulu sitelerde pivoxml ürüne _pivoseo_skip işaretini yazar/kaldırır.
ALTER TABLE master_stock_cards ADD COLUMN IF NOT EXISTS content_owner text;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'msc_content_owner_check') THEN
  ALTER TABLE master_stock_cards ADD CONSTRAINT msc_content_owner_check CHECK (content_owner IS NULL OR content_owner IN ('pivoxml','pivoseo'));
 END IF;
END $$;
