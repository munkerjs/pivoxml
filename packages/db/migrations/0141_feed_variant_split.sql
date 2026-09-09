-- Feed "Varyanta böl": renk/beden varyantlarını ayrı havuz ürünlerine patlatma ayarı (jsonb; null = kapalı).
ALTER TABLE "supplier_feeds" ADD COLUMN IF NOT EXISTS "variant_split" jsonb;
