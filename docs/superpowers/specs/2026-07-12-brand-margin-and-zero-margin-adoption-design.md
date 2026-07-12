# Marka-bazlı Marj + Devralmada "Kâr Marjını Sıfırla" — Tasarım (Spec)

**Tarih:** 2026-07-12 · **Durum:** Onaylandı (kullanıcı Q&A) · **Bağlam:** Kullanıcının eski yazılımı XML fiyatına **marka-bazlı %** ekleyerek site fiyatını üretiyor. Velocity devralınca bu farkı **sabit marj** olarak gömüyor → (a) marka kuralıyla çift-marj, (b) XML fiyatı değişince kayma → yanlış güncelleme.

## Çözüm (iki parça)
Fiyat kuralları zaten MSC fiyatının ÜSTÜNE uygulanıyor (`lib/msc/pricingRules.ts applyPricingRules`) ve **`brand` alanı destekli**. Yani marka % kuralı doğru mekanizma. Eksik: (A) devralmada marjı sıfırlama seçeneği, (B) toplu marka→% girişi.

### A) Devralma "Kâr marjını sıfırla" (SEÇENEK)
- `adoptReconcileBatch(tenantId, channelId, { ids, limit, zeroMargin? })`. `zeroMargin=true` iken YENİ MSC'lerin `margin_value` geri-hesabı yerine **0** yazılır (supplier_margin=0, margin_type=fixed zaten). Böylece taban = **ham XML/feed maliyeti**; marj marka kuralından gelir. `false` (varsayılan) → mevcut davranış (site fiyatını koru).
- `adoptBatch(channelId, ids?, zeroMargin?)` action + ReconcileTab'de **"Devralırken kâr marjını sıfırla (marj marka/fiyat kurallarından gelsin)"** anahtarı.

### B) Fiyat Kuralları › "Markalar" sekmesi (toplu marka-marj)
- Marka kaynağı: **sistemdeki ürünlerden otomatik** → `listDistinctBrands(tenantId)` (master_stock_cards.brand DISTINCT, boş olmayan).
- Marka-marj kuralı = tek koşullu (`brand eq X`) + `percent` fiyat kuralı. Tanıma: conditions.length===1 && field==="brand" && operator==="eq" && effectType==="percent".
  - `getBrandMargins(tenantId)` → mevcut marka-marj kurallarını {brand → {ruleId, percent}} olarak döner.
  - `saveBrandMargins(tenantId, [{brand, percent}])` → percent>0 ise kuralı upsert (ad "Marka: <brand>", condition brand eq <brand>, percent, priority 50, channelId null); percent boş/0 ise varsa siler.
- UI: PricingRulesClient'e **Markalar** sekmesi — tüm markalar tablosu (otomatik) + her birine % input (mevcut değerle dolu) + Kaydet.

## Etkileşim (doğruluk)
Devralma zeroMargin=true → MSC tabanı=ham maliyet; yayında marka kuralı +%X → satış = maliyet×(1+%X). XML maliyeti değişse bile marka % yeniden uygulanır → eski yazılımla aynı, çift-marj yok.

## Kapsam dışı / doğrulama
- Kategori/SKU bazlı toplu tablo (şimdilik yalnız marka; diğerleri mevcut kural formundan).
- Doğrulama: gerçek DB'de bir markaya % kuralı üret → applyPricingRules o markalı üründe uygular; devralma zeroMargin ile margin_value=0 yazar. tsc db 7 / web 23.
