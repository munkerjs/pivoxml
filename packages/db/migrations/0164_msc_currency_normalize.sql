-- Feed'den "TL"/"₺" gibi serbest yazımla gelen maliyet para birimi kanonik koda (TRY) çevrilir. Fiyat değişmez:
-- bu kartların kuru zaten 1 (TL); yalnız para birimi etiketi düzelir (UI/filtre "TL"yi döviz sanmasın).
UPDATE master_stock_cards SET cost_currency = 'TRY'
WHERE upper(btrim(cost_currency)) IN ('TL', 'TRL', '₺', 'TL.', 'TRY.', 'TÜRK LİRASI', 'TURK LIRASI') AND cost_currency <> 'TRY';
