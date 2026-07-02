# Çoklu Tedarikçi / Ürün Birleştirme — Tasarım

Tarih: 2026-07-03
Durum: Tasarım (onay bekliyor)

## Problem

Aynı fiziksel ürün, farklı tedarikçilere veya aynı tedarikçinin farklı feed'lerine ait
farklı eşleşme kodlarıyla (SKU/GTIN/ad) sisteme birden çok kez girebilir. Örnek:
- A tedarikçisi: "Mehmet Efendi Türk Kahvesi 200gr"
- B tedarikçisi: "Mehmet Efendi Türk Kahvesi Kolay İçim 200gr"

Bunlar tek satılabilir ürün olsa da bugün mimaride her feed ürünü **1:1** bir MSC'ye bağlı →
iki ayrı satış kalemi → iki ayrı yayın. Çok tedarikçi eklendikçe stok/fiyat yönetimi ve
"hangi ürünü hangi siteye açtım" takibi yönetilemez hale gelir.

## Hedef (v1)

Bir satılabilir ürünü (MSC) **birden çok tedarikçi kaynağına** bağlayabilmek; kullanıcı tek kart
yönetsin, sistem "aktif kaynak"tan fiyat ve stoğu türetip sitelere yansıtsın.

**v1 kapsam dışı:** Sipariş gelince hangi tedarikçiden satın alınacağının otomatik yönlendirmesi
(satın-alma routing). Sonraki faz. v1 yalnız **katalog stok/fiyat yönetimi**.

## Temel kararlar (onaylandı)

1. **Eşleştirme — sıfır AI ile başla:** barkod/GTIN kesin eşleşme + `pg_trgm` ad benzerliği.
   Embedding/LLM sonraki faza ertelendi. Otomatik birleştirme YOK — insan onayı zorunlu.
2. **Yalnız yayınlanan ürünler:** birleştirme önerileri sadece yayında olan MSC'ler için üretilir.
   İşlem Bekleyenler / Ürün Havuzu asla öneri almaz.
3. **Strateji ürün bazında, ürün detayında seçilir.** Global varsayılan yok.
4. **Fiyat ve stok stratejileri bağımsız.**

## Veri modeli

### `msc_sources` (yeni)
Bir MSC ↔ birden çok tedarikçi kaynağı (feed ürünü).
- `id`, `tenant_id`
- `msc_id` → master_stock_cards (cascade)
- `feed_product_id` → feed_products (cascade)
- `supplier_id`, `feed_id` (kolay filtre için)
- `is_primary` bool — içerik/kimlik referansı olan kaynak
- `priority` int — manuel öncelik sırası
- benzersiz: (`msc_id`, `feed_product_id`)
- Mevcut `master_stock_cards.source_feed_product_id` bu tabloya **primary** satır olarak taşınır
  (geriye dönük veri göçü; kolon şimdilik korunur, primary'nin gölgesi).

### `merge_suggestions` (yeni)
Bir yayınlanan MSC için aday tedarikçi-kaynağı önerileri.
- `id`, `tenant_id`
- `msc_id` → yayınlanan hedef MSC
- `candidate_feed_product_id` → eklenebilecek aday feed ürünü
- `method` enum: `barcode` | `trigram`
- `score` numeric (0-1; barkodda 1.0)
- `status` enum: `pending` | `merged` | `rejected`
- benzersiz: (`msc_id`, `candidate_feed_product_id`)

### `master_stock_cards` (ek kolonlar)
- `price_strategy` enum: `cheapest` | `primary` | `manual` (varsayılan `primary`)
- `stock_strategy` enum: `sum` | `price_source` | `max` (varsayılan `price_source`)

RLS: üç tablo/kolon değişikliği `0000_rls.sql` FOREACH dizisine eklenir.

## Eşleştirme motoru

Yayınlanan MSC'ler için aday üretir (öneri kuyruğunu doldurur):
1. **Barkod:** MSC.barcode = feed_product.gtin (ve MSC'ye zaten kaynak değilse) → `score=1.0, method=barcode`.
2. **Trigram:** Postgres `pg_trgm` uzantısı; aynı marka (veya marka boşsa aynı kategori) içinde
   `similarity(normalize(msc.name), normalize(fp.name)) >= eşik` (örn. 0.45). Blocking: yalnız aynı
   marka/kategori bloğu karşılaştırılır → O(n²) patlaması yok. GIN trigram index.
3. Normalizasyon: küçük harf, Türkçe karakter sadeleştirme, noktalama temizliği, birim standardı
   ("200gr"→"200 g"), yaygın pazarlama eklerinin ("kolay içim" vb.) ayrı token'lanması.

Motor ne zaman çalışır: feed pipeline sonunda (worker), o feed'e ait yeni/güncel ürünler için
yayınlanan MSC'lere karşı aday tarar + `merge_suggestions`'a yazar. Ağırlık düşük (indexli sorgu).

## Kaynak stratejisi (aktif kaynak seçimi)

Ortak çekirdek (`publishCore`) fiyat/stok hesabı bugün MSC ham alanlarından besleniyor. Bu,
"aktif kaynak"tan beslenecek şekilde genişletilir:

- **Fiyat stratejisi → aktif fiyat kaynağı:**
  - `cheapest`: stokta olan en düşük maliyetli kaynak.
  - `primary`: `is_primary` kaynak; tükenirse `priority` sırasında sonrakine düşer.
  - `manual`: `priority` sırasında stokta olan en üst kaynak.
  - Fiyat hesabı (iskonto/marj/kur/kural) seçilen kaynağın ham verisiyle yapılır.
- **Stok stratejisi → siteye giden stok:**
  - `sum`: tüm kaynakların stok toplamı.
  - `price_source`: yalnız aktif fiyat kaynağının stoğu.
  - `max`: kaynaklar arası en yüksek tekil stok.
- Tek kaynaklı (birleştirilmemiş) MSC'de davranış bugünküyle birebir aynı kalır (primary = tek kaynak).

Yayın + canlı senkron kendiliğinden doğru çalışır; kaynak tükenince strateji sonrakine geçer →
fiyat/stok güncellenir, sitelere yansır (mevcut `syncManyPublished` yolu).

## Birleştirme akışı

- **Birleştirme Önerileri** sayfası **Fiyat Kuralları menüsü altında** (`/pricing-rules/merge` veya benzeri).
  Liste: hedef yayınlanan ürün, aday ürün (tedarikçi/feed), yöntem, güven skoru, iki ürünün
  ad/görsel/fiyat karşılaştırması. Aksiyon: **Birleştir** / **Reddet**.
- **Birleştir:** aday feed ürünü hedef MSC'ye `msc_sources` satırı olarak eklenir (`is_primary=false`).
  Aday ürünün ayrı bir MSC'si varsa kapatılır; o MSC zaten bir siteye açıldıysa uzlaştırılır
  (yayından kaldır / kaynağı ana MSC'ye devret). Öneri `status=merged`.
- **Reddet:** `status=rejected`; aynı çift tekrar önerilmez.
- Yayınlanan ürün detayında yeni **"Tedarikçi Kaynakları"** tabı: bağlı kaynakları listeler,
  primary/priority ayarı, fiyat & stok stratejisi seçimi, kaynak çıkarma.

## Mevcut sisteme dokunuşlar

- `publishCore`: `channelExVatPrice` / `channelStock` "aktif kaynak" çözümü üzerinden hesaplar
  (tek kaynakta mevcut davranış korunur).
- `runEngine` (worker): propagate + senkron sonrası eşleştirme taraması adımı.
- Menü: Fiyat Kuralları altına "Birleştirme Önerileri" (öneri sayısı rozeti).
- MSC detay: "Tedarikçi Kaynakları" tabı.

## Açık/ertelenen

- Sipariş satın-alma yönlendirmesi (v2).
- Embedding + LLM eşleştirme katmanı (barkod+trigram yetersiz kalırsa v2).
