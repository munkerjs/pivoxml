-- Marka-bazlı "Yetkili Satıcı" beyanı (+ yetki belgesi URL'i). Marka VARLIK DEĞİL
-- (master_stock_cards.brand serbest metin) → (tenant, lower(brand)) tekil. Velocity eklentisi
-- ürünün markasını bununla eşleştirip ürün detayına "Yetkili Satıcı" kartı + belge popup'ı basar.
CREATE TABLE IF NOT EXISTS "brand_authorizations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "brand" text NOT NULL,
  "is_authorized" boolean NOT NULL DEFAULT true,
  "document_url" text NOT NULL DEFAULT '',
  "document_title" text NOT NULL DEFAULT '',
  "note" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "brand_auth_tenant_idx" ON "brand_authorizations" ("tenant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "brand_auth_tenant_brand_uniq" ON "brand_authorizations" ("tenant_id", lower("brand"));
