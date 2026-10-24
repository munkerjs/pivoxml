-- Rakip ürün önerileri: sayfa doğrulaması worker'da sırayla (öneri başına bir kez; lastmod değişirse yeniden).
-- checked_at = sayfa denendi (başarılı/başarısız), check_error = son hata. Öneriler artık keşifte silinip yazılmaz, birleştirilir.
ALTER TABLE competitor_suggestions ADD COLUMN IF NOT EXISTS checked_at timestamptz;
ALTER TABLE competitor_suggestions ADD COLUMN IF NOT EXISTS check_error text;
CREATE INDEX IF NOT EXISTS competitor_suggestions_verify_idx ON competitor_suggestions (target_id, status, checked_at);
-- Daha önce satır içi doğrulanmış olanlar tekrar açılmasın.
UPDATE competitor_suggestions SET checked_at = updated_at WHERE checked_at IS NULL AND (verified OR page_name IS NOT NULL);
