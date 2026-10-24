-- Rekabet Analizi: kıyas birim (adet) fiyatıyla. Feed fiyatı paket fiyatıdır ("50 Li" ₺220 → adet ₺4,40).
-- Grup fiyat alanları artık ADET fiyatı (4 ondalık); üyede paket adedi, grupta en uygun / kartın paket adedi.
ALTER TABLE competition_group_members ADD COLUMN IF NOT EXISTS pack integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS best_pack integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS current_pack integer;
ALTER TABLE competition_groups
  ALTER COLUMN min_cost TYPE numeric(16,4), ALTER COLUMN min_cost_any TYPE numeric(16,4), ALTER COLUMN avg_cost TYPE numeric(16,4),
  ALTER COLUMN max_cost TYPE numeric(16,4), ALTER COLUMN current_cost TYPE numeric(16,4), ALTER COLUMN saving TYPE numeric(16,4),
  ALTER COLUMN backup_cost TYPE numeric(16,4), ALTER COLUMN box_cost TYPE numeric(16,4);
