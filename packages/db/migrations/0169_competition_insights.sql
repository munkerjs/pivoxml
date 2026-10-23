-- Rekabet Analizi: manuel (muadil) eşleşme işareti, stok yedeği ve kâr etkisi (son 30 gün satış × birim fark).
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS has_manual boolean NOT NULL DEFAULT false;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS current_stock integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS backup_feed_product_id uuid;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS backup_supplier text;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS backup_cost numeric(14,2);
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS backup_stock integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS sold_30d integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS impact_30d numeric(14,2);
