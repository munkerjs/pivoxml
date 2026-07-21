-- Ağırlık artık normal bir senkron alanı (kullanıcı kararı: varsayılan AÇIK).
--
-- Eskiden yayın modalinde "Ağırlık" varsayılan İŞARETSİZ geliyordu (Woo'daki ağırlık alanı elle
-- min. sepet miktarı olarak kullanıldığı için ezilmesin diye). Bu yüzden mevcut yayınların
-- update_fields dizisinde "weight" YOK ve kod `updateFields.includes("weight")` ile süzdüğü için
-- panelde ağırlık değiştirilse bile siteye ASLA gitmiyordu.
--
-- update_fields = NULL "tüm alanlar" demektir → ona DOKUNULMAZ (zaten ağırlığı da kapsar).
-- Yalnız açıkça dizi olan kayıtlara "weight" eklenir.
UPDATE "msc_publications"
SET "update_fields" = "update_fields" || '["weight"]'::jsonb
WHERE jsonb_typeof("update_fields") = 'array'
  AND NOT ("update_fields" ? 'weight');
