-- Şirket bilgileri: KVKK/gizlilik metinlerinde gösterilecek veri sorumlusu bloğu
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "company_info" jsonb;
