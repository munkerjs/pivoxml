-- Müşteriye özel limit ez'leri (pakete ek). Anahtar=LimitKey, değer=sayı (null=sınırsız). Boş=paket limiti geçerli.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS limit_overrides jsonb;
