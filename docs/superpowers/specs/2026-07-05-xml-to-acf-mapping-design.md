# XML → ACF Özel Alan Otomatik Eşleme + Şablon (Faz D2) — Tasarım

**Tarih:** 2026-07-05
**Durum:** Onaylandı (kullanıcı) — şablon desteği dahil.
**Bağlam:** D1'de (elle ACF özel alanlar) kurulan altyapının üstüne, XML feed'inden gelen keyfi bir alanı
(ör. `<garanti>24 ay</garanti>`, `<uyumlu_modeller>…</uyumlu_modeller>`) mevcut **feed eşleştirme** motoruyla
bir özel alana bağlayıp MSC'ye otomatik doldurmak; ayrıca değeri bir **şablon** ile revize edebilmek
(ör. `Bu ürünün yetkili satıcıdan garantisi "24 ay" olarak sunulmaktadır.`).

## Amaç

1. Feed → Eşleştirme ekranında "Hedef Alan" olarak, kiracının **ACF özel alan tanımlarını** seçebilmek
   (`targetField = "custom:<defId>"`). Mevcut transform/birleştirme/önek pipeline aynen uygulanır.
2. Özel alan tanımına opsiyonel bir **şablon** eklemek; XML'den gelen değer şablona gömülerek yazılır.
3. Değer feed'den MSC'ye otomatik akar (sync'te), oradan yayında ACF meta'sına (D1 hattı).

## Kararlar

- Şablon **özel alan tanımında** durur (`custom_fields.template`), bir kez tanımlanır. Yer tutucu: **`{deger}`**
  (ve alternatif `{value}`). Boşsa ham değer kullanılır. Şablon YALNIZ XML-eşlemeli (D2) değerlere uygulanır;
  D1 elle giriş olduğu gibi kalır (kullanıcı zaten nihai metni yazar).
- Feed-eşlemeli özel-değer anahtarları sync'te güncellenir; elle girilen (mapping'i olmayan) anahtarlar korunur
  (jsonb merge). Özel-değer başına ayrı kilit yok.
- Tanımlar kiracı-global (D1), eşleme feed-başına.

## Bileşenler

### 1. Şema (migration 0061)
- **`feed_products.custom_values jsonb NOT NULL DEFAULT '{}'`** — feed ürününde yakalanan özel-değerler (`{ defId: değer }`).
- **`custom_fields.template text`** — opsiyonel şablon.
- RLS değişmez (mevcut tablolara kolon).

### 2. Saf `applyTemplate` (`packages/db/src/feeds-transforms.ts`)
```ts
export function applyTemplate(template: string | null | undefined, value: string): string {
  if (!template || !template.trim()) return value;
  return template.replaceAll("{deger}", value).replaceAll("{value}", value);
}
```
Birim testli (şablonlu, şablonsuz, çoklu yer tutucu).

### 3. DB — custom-fields modülü + MSC
- `CustomFieldRow`/`CustomFieldInput`'a `template: string | null` eklenir; `ASSIGNABLE`'a `"template"`.
- (feed_products) `FeedProductInput`'a `customValues?: Record<string,string>`; `bulkUpsertFeedProducts` values + ON CONFLICT set'ine `customValues`; **dataHash'e customValues dahil edilir** (değişince güncelleme tetiklensin — `dataHash` hesaplayan yer feeds-pipeline).

### 4. Pipeline — `evaluateProduct` (`packages/db/src/feeds-pipeline.ts`)
- `ctx`'e `customTemplates?: Record<string, string | null>` (defId → template) eklenir.
- Bir mapping'in `targetField`'i `custom:` ile başlıyorsa: değeri normal üret (transform/combine/affix aynen),
  sonra `applyTemplate(ctx.customTemplates?.[defId], v)` uygula ve `product.customValues[defId]`'e yaz
  (standart kolon yerine). `defId = targetField.slice("custom:".length)`.
- `dataHash`'e `customValues` katılır.

### 5. Worker — `runEngine`
- Feed işlemeden önce `listCustomFields(tid)` ile tanımları yükle; `defId → template` haritasını evaluateProduct
  ctx'ine geçir. (Worker tsx `@/` çözmediğinden import zinciri relative kalmalı — evaluateProduct zaten @velocity/db.)

### 6. Yayılım — `propagateFeedToMscs` (`packages/db/src/msc.ts`)
- UPDATE'e ekle: `custom_values = COALESCE(m.custom_values, '{}'::jsonb) || COALESCE(p.custom_values, '{}'::jsonb)`
  (feed'in eşlediği anahtarlar güncellenir; MSC'de elle girilen diğer anahtarlar korunur). Kilit alanı yok.

### 7. UI — Eşleştirme hedefine özel alanlar
- `feeds/[id]/mappings/page.tsx`: `listCustomFields(tid)` yükle; `PRODUCT_FIELDS`'e ek olarak her tanım için
  `{ key: "custom:" + d.id, label: "Özel: " + d.label }` ekleyip `targetFields` + `FIELD_LABELS`'a kat.
  MappingForm/MappingsTable jenerik olduğu için ekstra değişiklik gerekmez (dropdown'da görünür).

### 8. UI — Özel alan tanımı formu (Araçlar → Özel Alanlar)
- CustomFieldsManager modalına **"Şablon (opsiyonel)"** `<textarea>` eklenir; ipucu: `{deger}` yer tutucusu
  XML'den gelen değerle değiştirilir (ör. `... garantisi {deger} olarak sunulmaktadır.`). `saveCustomField`
  `template`'i geçirir.

## Veri akışı

Araçlar'da tanım (+ opsiyonel şablon) → Feed Eşleştirme'de XML alanı → "Özel: <ad>" hedefe bağla (transformlarla)
→ senkronda `evaluateProduct` değeri üretir + şablonu uygular → `feed_products.custom_values` → `propagateFeedToMscs`
merge → `master_stock_cards.custom_values` → yayında `customFieldMeta` (D1) ile ACF meta'sı.

## Hata yönetimi / sınırlar
- Şablon boşsa ham değer. Yer tutucu yoksa şablon aynen (değer eklenmez) — kullanıcı sorumluluğu.
- Silinen tanımın feed_products/MSC'deki yetim değeri publish'te yok sayılır (D1 davranışı).
- Özel-değerler `dataHash`'e girdiğinden, yalnız değer değişince güncelleme tetiklenir (gereksiz yazım yok).

## Test
- **Birim:** `applyTemplate` (şablonlu/şablonsuz/çoklu yer tutucu). evaluateProduct'ın `custom:` dalı için
  mevcut pipeline test tarzında bir vaka (mapping `custom:<id>` + şablon → customValues doğru).
- **Manuel:** Bir feed'de `<garanti>` alanını "Özel: Garanti"ye eşle, tanıma şablon gir, senkron çalıştır →
  MSC "Özel Alanlar"da şablonlu değeri gör → yayında ACF alanında göründüğünü doğrula.

## Açık uçlar (ertelenen)
- Özel-değer başına kilit (feed'in ezmesini engelleme) — gerekirse lockedFields'e `custom:<id>` ile eklenebilir.
- Şablonda koşullu/çok alanlı ifadeler (yalnız tek değer yer tutucu).
