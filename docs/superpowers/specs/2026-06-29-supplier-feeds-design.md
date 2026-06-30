# Tedarikçi Feedleri (XML İçe Aktarma) — Tasarım

- Tarih: 2026-06-29
- Durum: Onaylandı (tasarım)
- Kapsam: Müşterinin (tenant) tedarikçilerine ait XML feed'lerini tanımlama, alan eşleme,
  filtre kuralları ve ürün havuzuna (staging) içe aktarma. Eski "İçe Aktarma" menüsü
  **"Tedarikçi Feedleri"** olarak yeniden adlandırılır (`/feeds`).

## 1. Kararlar (onaylandı)

| Konu | Karar |
| --- | --- |
| Çalıştırma | Manuel **"Şimdi Çalıştır"** pipeline'ı çalıştırır (job_runs'a loglar); cron ayarı saklanır. Gerçek otomatik zamanlama (worker/harici tetikleyici) sonraki iterasyon. |
| XML kaynağı | Sunucu feed URL'sini **canlı çeker** (auth/header/encoding/UA/proxy ile), `fast-xml-parser` ile ayrıştırır. |
| Ürün tablosu | **Feed-bazlı staging havuzu** (`feed_products`). Master ürün kartı + kanal eşleştirme/push AYRI modül (sonra). |
| İnşa sırası | **F1 → F2 → F3 → F4**. |
| Yerleşim | Tümü tenant-scoped + RLS; mevcut `suppliers` desenini izler. |

## 2. Veri modeli (yeni şema dosyası `schema/feeds.ts`, tenant-scoped + RLS)

### 2.1 supplier_feeds
`id, tenantId, supplierId(FK suppliers), name, xmlUrl, status(bool), productBatchSize(int default 500),
matchMethod(enum: barcode_barcode | sku_sku[default] | xmlid_sku | xmlid_barcode),
productNodePath(text), authUsername(text?), authPasswordEnc(text? şifreli),
authHeaders(jsonb default {}), encoding(text default 'UTF-8'), userAgent(text?), proxyIp(text?),
fallbackCurrency(enum: TRY|USD|EUR|GBP default TRY), fxSource(enum: manual|tcmb default tcmb),
scheduleStatus(bool default false), cronExpr(text?), lastRunAt(timestamptz?), createdAt, updatedAt`

### 2.2 feed_field_mappings
`id, feedId(FK), targetField(text), sourcePath(text), isAttribute(bool default false),
multiValueStrategy(enum: direct|sum|first|last|concat|average|max|min|count default direct),
defaultValue(text?), transforms(jsonb default []), required(bool default false), sortOrder(int default 0)`

### 2.3 feed_filter_rules
`id, feedId(FK), name, isActive(bool default true), priority(int default 0),
conditionLogic(enum: and|or default and),
actionType(enum: skip|set_value|add_subtract|multiply|apply_discount),
actionConfig(jsonb default {}), createdAt, updatedAt`

### 2.4 feed_filter_conditions
`id, ruleId(FK), sourcePath(text),
operator(enum: eq|contains|not_contains|neq|starts_with|ends_with|gt|lt|gte|lte|empty|not_empty|in_list|not_in_list),
compareValue(text?), sortOrder(int default 0)`

### 2.5 feed_products (28 alan + datahash, staging havuzu)
`id, tenantId, feedId(FK), supplierId(FK), name, sku, matchValue, mpn, brand, description,
shortDescription, price(numeric 14,4), priceConverted(numeric 14,4), currency(text),
vat(numeric 6,2), stock(int), minOrder(int), maxOrder(int), stockUnit(text), en(numeric 12,3),
boy(numeric 12,3), yukseklik(numeric 12,3), genislik(numeric 12,3), weight(numeric 12,3),
extraShipping(numeric 12,2), images(jsonb default []), status(bool default true),
dataHash(text), createdAt, updatedAt`
İndeks: `(feedId, matchValue)` benzersiz değil ama hızlı arama için index; upsert anahtarı `(feedId, matchValue)`.

> **MatchValue** zorunlu mantıksal alandır: alan eşlemesinde `matchValue` hedefi mutlaka eşlenmeli
> (matchMethod'a göre barkod veya SKU değeriyle beslenir). Tüm eşleştirme/karşılaştırma bundan yürür.

## 3. Sabit listeler (kod-tanımlı katalog, `@velocity/db/feeds-catalog.ts`)

- **MATCH_METHODS:** barcode_barcode, sku_sku, xmlid_sku, xmlid_barcode (etiketleriyle).
- **MULTI_VALUE_STRATEGIES:** direct, sum, first, last, concat, average, max, min, count.
- **TRANSFORMS (geniş):** to_int, to_float, round0, round2, ceil, floor, abs, trim, strip_html,
  uppercase_tr, lowercase_tr, capitalize_words_tr, slugify, comma_to_dot, dot_to_comma,
  strip_currency_symbols, strip_non_numeric, collapse_spaces, remove_html_entities, default_zero.
  (Liste genişletilebilir; her transform saf bir string/number dönüştürücü.)
- **OPERATORS:** eq, contains, not_contains, neq, starts_with, ends_with, gt, lt, gte, lte,
  empty, not_empty, in_list, not_in_list.
- **ACTION_TYPES:** skip, set_value, add_subtract, multiply, apply_discount.
- **ENCODINGS:** UTF-8, ISO-8859-9, windows-1254, ISO-8859-1, windows-1252, UTF-16LE, US-ASCII.
- **USER_AGENTS:** yaygın Chrome/Firefox/Safari/Edge/Googlebot + "Manuel" (seçilince serbest giriş).
- **CURRENCIES:** TRY, USD, EUR, GBP.
- **CRON_PRESETS:** her 5/10/15/30 dk, saatlik, her 2/3/6/12 saat, her gün gece yarısı + "Manuel"
  (seçilince serbest cron girişi).
- **PRODUCT_TARGET_FIELDS:** feed_products'taki 28 alanın eşlenebilir olanları (name, sku, matchValue,
  mpn, brand, description, shortDescription, price, currency, vat, stock, minOrder, maxOrder,
  stockUnit, en, boy, yukseklik, genislik, weight, extraShipping, images).

## 4. "XML Yapısını Getir" mekanizması

Server action `fetchFeedSample(cfg)`: feed URL'sini auth (basic/header), encoding, userAgent, proxy
ile çeker; `fast-xml-parser` ile ayrıştırır; `productNodePath` verildiyse o düğümleri, verilmediyse
en sık tekrar eden düğümü tahmin ederek ilk ~20 ürün bloğunu döner. Sonuç: her ürün için
düzleştirilmiş `path → value` listesi (+ attribute'lar `@_` ön ekiyle). UI tek ürün gösterir,
**ileri/geri** ile gezinir; "XML'den Seç"te bir path'e tıklayınca ilgili forma yazılır. Aynı
mekanizma alan eşleme ve filtre koşullarında kullanılır.

## 5. Feed detay sekmeleri

Kayıttan **önce** (yeni feed formu) 6 sekme:
1. **Genel:** Feed Adı, Tedarikçi (select), XML Kaynağı (URL), Durum, Ürün Kalıbı (batch size).
2. **Eşleştirme:** Eşleştirme Yöntemi (4 seçenek, sku_sku varsayılan), XML'deki Ürün Bloğu
   (+ "XML Yapısını Getir" butonu, ileri/geri).
3. **Kimlik Doğrulama:** Kullanıcı Adı, Şifre, Özel HTTP Başlıkları (JSON).
4. **Teknik:** Karakter Kodlaması (select), User-Agent (select + Manuel), Proxy Sunucu IP.
5. **Finansal:** Varsayılan Para Birimi (fallback), Döviz Kuru Kaynağı (manuel|TCMB).
6. **Planlama:** Durum, Çalışma Aralığı (cron preset + Manuel).

Kayıttan **sonra** (feed detay/düzenle) ek sekmeler:
- **Alan Eşleştirmeleri:** grid (sütunlar: Hedef Alan, Kaynak Alan, Varsayılan Değer, XML Özellikli mi?,
  Zorunlu Alan) + "Yeni Ekle" formu (Hedef Alan select, Kaynak Alan + "XML'den Seç", XML Özellikli mi?,
  Birden Fazla Değer stratejisi, Varsayılan Değer, Veri Dönüşüm Adımları (çoklu), Zorunlu).
- **Filtre Kuralları:** grid (Kural Adı, Hedef Alan/Aksiyon, Koşul Sayısı, Aksiyon Türü, Öncelik, Durum)
  + "Yeni Ekle" (Kural Adı, Aktif, Öncelik, Koşul Bağlantısı (Ve/Veya), Aksiyon Tipi). Kurala girince
  **Koşullar** grid'i (XML Kaynak Yolu, Operatör, Karşılaştırma Değeri, Durum; toplu sil/yeni ekle) +
  **A/B Testi** alanı: girilen matchValue (barkod/SKU) için kuralları çalıştırıp çekilir/çekilmez +
  hangi kural sonucunu gösterir.
- **Ürün Havuzu:** salt-okunur grid (Görsel, Marka, Ürün Adı, Stok Kodu, Ham XML Fiyatı, KDV, Stok,
  Para Birimi, Min Sipariş, Durum + işlem dropdown'u). Yeni ekleme yok (veri XML'den gelir).

## 6. İçe-aktarma motoru (F4, manuel "Şimdi Çalıştır")

`apps/web/src/lib/feeds/` altında saf fonksiyonlar (test edilebilir) + bir orkestratör:
1. **fetch+parse:** URL'den XML çek, `productNodePath` ürün listesini al.
2. **map:** her ürün için alan eşlemelerini uygula — sourcePath (attribute ise `@_`), çok-değer
   stratejisi, dönüşüm adımları sırayla, boşsa varsayılan; `required` ve değer yoksa ürünü atla.
3. **filter:** kuralları öncelik sırasıyla uygula — koşullar (and/or) sağlanırsa aksiyon (skip,
   set_value, add_subtract, multiply, apply_discount).
4. **finance:** para birimi yoksa fallback; dövizliyse fxSource (TCMB) ile `priceConverted` (TRY).
5. **hash+upsert:** alanlardan `dataHash` (sha256) hesapla; `(feedId, matchValue)` ile upsert —
   yoksa ekle, varsa ve hash değiştiyse güncelle, aynıysa atla. job_runs'a sayaçlarla logla.

**A/B test:** girilen matchValue için (matchMethod'a göre) eşleşen ham ürünü bulur, map+filter
sonucunu döner: çekilir mi, hangi kural elemiş.

## 7. Bağımlılıklar & güvenlik

- `fast-xml-parser` (apps/web — sunucu tarafı parse).
- `authPasswordEnc` mevcut `encryptSecret` ile şifrelenir.
- Tüm feed verileri tenant-scoped (RLS); server action'lar `currentTenantId()` ile çalışır.

## 8. Test

- Saf fonksiyonlar (Vitest, DB'siz): transform uygula, çok-değer stratejisi, operatör değerlendirme,
  alan eşleme (attribute + default + required), filtre kural değerlendirme, dataHash kararlılığı,
  XML parse → düzleştirme (örnek XML string).
- DB (Testcontainers): feed CRUD, mapping/rule/condition CRUD, feed_products upsert (hash ile
  güncelle/atla), RLS izolasyonu.

## 9. İnşa dilimleri (her biri spec'in bu bölümünü uygular)

- **F1 — Feed Tanımı:** `supplier_feeds` şema+RLS+migration, feeds db modülü, katalog sabitleri,
  nav yeniden adlandırma (`/imports`→`/feeds`, "Tedarikçi Feedleri"), feed liste grid'i, 6 sekmeli
  yeni/düzenle formu + kaydet, `fetchFeedSample` + "XML Yapısını Getir" (ileri/geri).
- **F2 — Alan Eşleştirmeleri:** `feed_field_mappings` şema+modül, transform/çok-değer katalogları +
  saf uygulayıcılar (test), feed detayında grid + form (XML'den seç).
- **F3 — Filtre Kuralları:** `feed_filter_rules` + `feed_filter_conditions` şema+modül, operatör/
  aksiyon katalogları + değerlendirici (test), grid + form + koşullar + A/B test.
- **F4 — Ürün Havuzu + Motor:** `feed_products` şema+modül, `lib/feeds` pipeline (test), "Şimdi
  Çalıştır", Ürün Havuzu grid'i, job_runs loglama.

## 10. Kapsam dışı (sonraki iterasyon)

- Gerçek cron zamanlayıcı/worker (şimdilik manuel çalıştırma + cron saklama).
- Master ürün kartı + ürün eşleştirme + çok-kanal push.
- Görsel indirme/yeniden barındırma (şimdilik görsel URL'leri json olarak saklanır).
