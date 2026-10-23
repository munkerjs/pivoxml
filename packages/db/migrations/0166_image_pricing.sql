-- Görsel üretim fiyatlandırması: yönetimin belirlediği müşteriye gösterilen fiyat (model id → USD) + kullanım loguna
-- faturalanan tutar. Gerçek maliyet (cost_usd) yönetim raporunda kalır; müşteri ekranları billed_usd'yi gösterir.
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS image_pricing jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE ai_usage_logs ADD COLUMN IF NOT EXISTS billed_usd numeric(12,6);
