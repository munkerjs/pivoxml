-- Varyasyonlu ürün (2026-11-30, Adım 2): ayrı renk ürünleri tek varyasyonlu ürüne dönüştürülünce eski (basit) ürünler sitede
-- taslağa alınır ve `_vst_redirect_to` ile yeni ürüne 301 yönlenir. Eski ürün id'leri burada tutulur: yetim/devralma/mutabakat
-- ekranları onları "bağlantısız" saymasın (silinirse yönlendirme kaybolur). İdempotent.
ALTER TABLE msc_variant_parents ADD COLUMN IF NOT EXISTS retired_ids integer[] NOT NULL DEFAULT '{}';
