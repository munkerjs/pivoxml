-- Affiliate çok platform (Etsy / eBay) + "aynı ürün birden çok platformda" (tek inceleme sayfası, çok satın alma düğmesi).
-- 1) affiliate_products.primary_id: bu ürün başka bir ürünün TEKLİFİDİR (ana ürün içerik/görsel/özellik kaynağı; teklif yalnız
--    platform + ortaklık bağlantısı + tıklama). Tek düzey: teklifin teklifi olmaz (uygulama denetler). Ana ürün silinirse teklif
--    bağımsız ürüne döner (SET NULL). lang = ilanın dili (Etsy listing.language / eBay pazarı), affiliate_url = platformun
--    verdiği hazır ortaklık bağlantısı (eBay itemAffiliateWebUrl).
-- 2) affiliate_settings: Etsy Open API v3 anahtarları + Awin (Etsy ortaklığı), eBay Browse API (OAuth client credentials) + EPN.
--    Gizli değerler şifreli (*_enc, packages/db/src/crypto.ts).
-- 3) affiliate_clicks: tıklama teklif/platform başına (offer_id = tıklanan teklifin ürünü; ana ürünün kendi düğmesi = product_id).
--    Eski satırlar offer_id = product_id ile doldurulur; birincil anahtar offer_id'yi içerecek şekilde yenilenir.
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS primary_id uuid REFERENCES affiliate_products(id) ON DELETE SET NULL;
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS lang text;
ALTER TABLE affiliate_products ADD COLUMN IF NOT EXISTS affiliate_url text;
CREATE INDEX IF NOT EXISTS affiliate_products_primary_idx ON affiliate_products (tenant_id, primary_id) WHERE primary_id IS NOT NULL;
ALTER TABLE affiliate_products DROP CONSTRAINT IF EXISTS affiliate_products_primary_not_self;
ALTER TABLE affiliate_products ADD CONSTRAINT affiliate_products_primary_not_self CHECK (primary_id IS NULL OR primary_id <> id);

ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS etsy_keystring_enc text;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS etsy_secret_enc text;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS awin_publisher_id text NOT NULL DEFAULT '';
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS awin_etsy_mid text NOT NULL DEFAULT '';
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS ebay_client_id text NOT NULL DEFAULT '';
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS ebay_client_secret_enc text;
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS ebay_campaign_id text NOT NULL DEFAULT '';
ALTER TABLE affiliate_settings ADD COLUMN IF NOT EXISTS ebay_marketplace text NOT NULL DEFAULT 'EBAY_US';

ALTER TABLE affiliate_clicks ADD COLUMN IF NOT EXISTS offer_id uuid;
UPDATE affiliate_clicks SET offer_id = product_id WHERE offer_id IS NULL;
ALTER TABLE affiliate_clicks ALTER COLUMN offer_id SET NOT NULL;
ALTER TABLE affiliate_clicks ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT '';
UPDATE affiliate_clicks c SET platform = CASE
    WHEN p.marketplace ~* '^(www\.)?etsy\.' THEN 'etsy'
    WHEN p.marketplace ~* '^(www\.)?ebay\.' THEN 'ebay'
    ELSE 'amazon' END
  FROM affiliate_products p WHERE p.id = c.offer_id AND c.platform = '';
ALTER TABLE affiliate_clicks DROP CONSTRAINT IF EXISTS affiliate_clicks_pkey;
ALTER TABLE affiliate_clicks ADD CONSTRAINT affiliate_clicks_pkey PRIMARY KEY (product_id, channel_id, offer_id, day, device);
CREATE INDEX IF NOT EXISTS affiliate_clicks_tenant_platform_idx ON affiliate_clicks (tenant_id, platform, day);
