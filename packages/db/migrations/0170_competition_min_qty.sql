-- Rekabet Analizi: tedarikçinin minimum satış adedi (koli şartı). "En uygun" ve "daha ucuzu var" yalnız aynı ya da daha az
-- adet şartıyla alınabilen tekliflerle hesaplanır; yalnız koli alımında ucuz olan teklif ayrı (box_*) gösterilir.
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS current_min_qty integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS box_cost numeric(14,2);
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS box_min_qty integer;
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS box_supplier text;
ALTER TABLE competition_group_members ADD COLUMN IF NOT EXISTS min_qty integer;
