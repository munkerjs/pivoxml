-- Affiliate Marketing (PivoAffiliate): kaynak platformlar (Amazon vb. + takip etiketi), kendi kategori/marka ağacı,
-- link ile eklenen ürünler (scraper verisi) ve ürün yorumları. Satış kartlarından (MSC) BAĞIMSIZ — ürün bizim
-- stoğumuz değil, platforma giden "harici/affiliate" üründür. İçerik/yayın/istatistik tabloları sonraki adımda.
CREATE TABLE IF NOT EXISTS affiliate_platforms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'amazon',
  name text NOT NULL,
  domain text NOT NULL,
  tracking_tag text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_platforms_uniq ON affiliate_platforms (tenant_id, kind, lower(domain));

CREATE TABLE IF NOT EXISTS affiliate_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES affiliate_categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_categories_uniq
  ON affiliate_categories (tenant_id, COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

CREATE TABLE IF NOT EXISTS affiliate_brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_brands_uniq ON affiliate_brands (tenant_id, lower(name));

CREATE TABLE IF NOT EXISTS affiliate_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  platform_id uuid REFERENCES affiliate_platforms(id) ON DELETE SET NULL,
  category_id uuid REFERENCES affiliate_categories(id) ON DELETE SET NULL,
  brand_id uuid REFERENCES affiliate_brands(id) ON DELETE SET NULL,
  marketplace text NOT NULL,
  external_id text NOT NULL,
  source_url text NOT NULL,
  title text NOT NULL DEFAULT '',
  price numeric(14,2),
  list_price numeric(14,2),
  currency text,
  rating numeric(3,2),
  review_count integer,
  availability text,
  raw_brand text,
  category_path jsonb NOT NULL DEFAULT '[]'::jsonb,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  videos jsonb NOT NULL DEFAULT '[]'::jsonb,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  specs jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  scrape_status text NOT NULL DEFAULT 'pending',
  scrape_error text,
  scraped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_products_uniq ON affiliate_products (tenant_id, marketplace, external_id);
CREATE INDEX IF NOT EXISTS affiliate_products_category_idx ON affiliate_products (tenant_id, category_id);
CREATE INDEX IF NOT EXISTS affiliate_products_brand_idx ON affiliate_products (tenant_id, brand_id);

CREATE TABLE IF NOT EXISTS affiliate_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES affiliate_products(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  author text NOT NULL DEFAULT '',
  rating numeric(2,1),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  review_date text NOT NULL DEFAULT '',
  verified boolean NOT NULL DEFAULT false,
  helpful_votes integer NOT NULL DEFAULT 0,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_selected boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_reviews_uniq ON affiliate_reviews (product_id, external_id);
CREATE INDEX IF NOT EXISTS affiliate_reviews_tenant_idx ON affiliate_reviews (tenant_id, product_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['affiliate_platforms','affiliate_categories','affiliate_brands','affiliate_products','affiliate_reviews'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velocity_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO velocity_app;', t);
    END IF;
  END LOOP;
END $$;
