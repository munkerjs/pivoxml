-- AI ürün videosu Affiliate ürünlerine de açılır: bir video işi ya bir MSC'ye ya bir affiliate ürüne bağlıdır (tam olarak biri).
-- Affiliate ürünün PivoXML'de üretilen/eklenen videoları ayrı alanda (own_videos): Amazon/Etsy'den toplanan `videos` tazelemede
-- yeniden yazılır, kullanıcının videoları ona karışmaz. Yayında ikisi birlikte `_pa_videos` metasına gider (önce own_videos).
-- RLS: product_video_jobs ve affiliate_products zaten tenant_isolation politikalı (0191 / 0181) — yeni kolonlar onu kullanır.
ALTER TABLE product_video_jobs ADD COLUMN IF NOT EXISTS affiliate_product_id uuid REFERENCES affiliate_products(id) ON DELETE CASCADE;
ALTER TABLE product_video_jobs ALTER COLUMN msc_id DROP NOT NULL;
ALTER TABLE product_video_jobs DROP CONSTRAINT IF EXISTS product_video_jobs_owner_check;
ALTER TABLE product_video_jobs ADD CONSTRAINT product_video_jobs_owner_check CHECK (num_nonnulls(msc_id, affiliate_product_id) = 1);
CREATE INDEX IF NOT EXISTS product_video_jobs_affiliate_idx ON product_video_jobs (tenant_id, affiliate_product_id, created_at DESC)
  WHERE affiliate_product_id IS NOT NULL;

-- [{kind:"file", url:"/uploads/videos/v-….mp4", name, size, mime, title?, poster?, jobId?} | {kind:"youtube", id, title?, jobId?}]
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS own_videos jsonb NOT NULL DEFAULT '[]'::jsonb;
