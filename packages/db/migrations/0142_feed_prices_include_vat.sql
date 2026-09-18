-- Kaynak XML fiyatının KDV dahil olup olmadığı; mevcut feed davranışı korunur.
ALTER TABLE supplier_feeds ADD COLUMN IF NOT EXISTS prices_include_vat boolean NOT NULL DEFAULT false;
