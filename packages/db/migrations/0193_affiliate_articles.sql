-- Affiliate İçerikler > "Yeni Üret" (2026-11-04):
-- 1) affiliate_articles: ÇOK ürünlü içerik — karşılaştırma (compare, 2-6 ürün), "en iyi X" listesi (roundup), satın alma rehberi
--    (guide). Tek ürünlü içerikler (site inceleme sayfası / YouTube) affiliate_contents'te kalır. data jsonb şeması
--    apps/web/src/lib/affiliate/articles.ts (ArticleContent); options = ton/uzunluk/konu/ek yönlendirme; edited = elle düzeltildi.
-- 2) affiliate_article_publications: içeriğin bir affiliate sitesinde WordPress YAZISI olarak yayını (ürün kutuları
--    [pa_product] / karşılaştırma [pa_compare] kısa kodlarıyla). Silinen içerik önce sitede çöpe atılır (uygulama).
-- 3) Liste ekranlarının (sunucu taraflı sayfalama/süzgeç/sıralama) indeksleri. Hepsi idempotent.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS affiliate_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL,
  lang text NOT NULL,
  title text NOT NULL DEFAULT '',
  product_ids uuid[] NOT NULL DEFAULT '{}',
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  model text,
  edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_articles_tenant_idx ON affiliate_articles (tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_articles_products_idx ON affiliate_articles USING gin (product_ids);

ALTER TABLE affiliate_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_articles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_articles;
CREATE POLICY tenant_isolation ON affiliate_articles
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS affiliate_article_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  article_id uuid NOT NULL REFERENCES affiliate_articles(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  wp_post_id integer,
  link text,
  status text NOT NULL DEFAULT 'published',
  last_error text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_article_publications_uniq ON affiliate_article_publications (article_id, channel_id);
CREATE INDEX IF NOT EXISTS affiliate_article_publications_channel_idx ON affiliate_article_publications (tenant_id, channel_id);

ALTER TABLE affiliate_article_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_article_publications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON affiliate_article_publications;
CREATE POLICY tenant_isolation ON affiliate_article_publications
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_articles TO velocity_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON affiliate_article_publications TO velocity_app;
  END IF;
END $$;

-- Liste ekranları: varsayılan sıralama + ad araması (ILIKE '%…%' → trigram) + kategori ağacı + yayın/içerik listeleri.
CREATE INDEX IF NOT EXISTS affiliate_products_tenant_created_idx ON affiliate_products (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_products_title_trgm_idx ON affiliate_products USING gin (lower(title) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS affiliate_categories_parent_idx ON affiliate_categories (tenant_id, parent_id);
CREATE INDEX IF NOT EXISTS affiliate_publications_tenant_updated_idx ON affiliate_publications (tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_contents_tenant_updated_idx ON affiliate_contents (tenant_id, updated_at DESC);
