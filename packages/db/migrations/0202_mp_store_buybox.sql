-- Pazaryeri mağaza aynası: buybox (Trendyol buybox-information) + eşleştirme önerisi için ad benzerliği indeksi.
ALTER TABLE mp_store_products ADD COLUMN IF NOT EXISTS buybox_order integer;
ALTER TABLE mp_store_products ADD COLUMN IF NOT EXISTS buybox_price numeric(14,2);
ALTER TABLE mp_store_products ADD COLUMN IF NOT EXISTS buybox_second numeric(14,2);
ALTER TABLE mp_store_products ADD COLUMN IF NOT EXISTS buybox_multi boolean;
ALTER TABLE mp_store_products ADD COLUMN IF NOT EXISTS buybox_at timestamptz;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS master_stock_cards_name_trgm_idx ON master_stock_cards USING gin (lower(name) gin_trgm_ops);
-- Eşleştirme önerisi (barkod/SKU ↔ kart): kart tablosunda bu alanlarda indeks yoktu → her satır 60k kart taraması.
CREATE INDEX IF NOT EXISTS master_stock_cards_tenant_barcode_idx ON master_stock_cards (tenant_id, barcode) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS master_stock_cards_tenant_sku_idx ON master_stock_cards (tenant_id, sku) WHERE deleted_at IS NULL;
