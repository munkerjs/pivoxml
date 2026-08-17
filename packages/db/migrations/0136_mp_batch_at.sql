-- Pazaryeri batch gönderim zamanı: worker reconcile'da YAŞ sınırı (>45 dk çözülemeyen batch izlemeden düşer).
ALTER TABLE "msc_publications" ADD COLUMN IF NOT EXISTS "mp_batch_at" timestamp with time zone;
