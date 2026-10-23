-- Rekabet Analizi senkron ayarları (gece tam tarama + saat, feed sonrası otomatik karşılaştırma).
ALTER TABLE competition_state ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;
