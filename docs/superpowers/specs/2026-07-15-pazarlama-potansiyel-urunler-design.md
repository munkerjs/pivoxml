# Pazarlama › Potansiyel Ürünler — Tasarım

- **Tarih:** 2026-07-15
- **Durum:** Onaylandı (tasarım) → plan bekleniyor
- **Branch:** feat/shadcn-rebuild

## Problem / Motivasyon

Tedarikçi feed'lerinden milyonlarca ham ürün akıyor. Sistem arz tarafında (feed → havuz → MSC → yayın) ve fiyatlandırmada güçlü; ancak **"bugün hangi ürünlerle, hangi kâr marjıyla bir mağaza kurmalıyım?"** sorusuna cevap vermiyor. Darboğaz insan triyajı: kullanıcı milyonlarca ürünü tek tek eleyerek satılabilir olanları seçmek zorunda.

## Amaç (v1)

Yeni **Pazarlama** menü grubu ve ilk özelliği **Potansiyel Ürünler** ile:
1. Havuzu **kategori bazlı fırsat konseptleri** olarak sun (metrikli, sıralı).
2. Her ürünü **Satılabilirlik Skoru** ile sırala (mevcut veriden, ek maliyet yok).
3. Kullanıcı bir **hedef kâr marjı** girsin; sistem bunu taşıyan ürünleri ve **potansiyel kâr projeksiyonunu** göstersin.
4. Seçili seti **hedef marjla toplu İşleme Al + bir WooCommerce kanalına toplu yayınla** ("Mağaza Kur").

## Amaç dışı (v1 — ertelendi)

- Kayıtlı "Mağaza Planı" entity'si (v1 aksiyon anlıktır).
- Barkodla (GTIN) pazar fiyatı / rakip keşfi ve gerçek talep verisi (**v2**).
- Otomatik kurallar ("skor > 80 olanı otomatik kur").
- Bestseller/satış geri-beslemesi.
- Yeni WooCommerce kanalı bağlama akışını bu ekrana gömmek (kanal Siteler sayfasında kurulur, burada **seçilir**).

## Yerleşim

- `apps/web/src/components/layout/nav-data.ts` → yeni **Pazarlama** NavGroup (ikon: `Rocket` veya `Megaphone`; nav-data'da mevcut olan seçilir).
- İlk madde: **Potansiyel Ürünler** → `/marketing/opportunities`.
- Route: `apps/web/src/app/(with-layout)/marketing/opportunities/page.tsx` (+ client grid bileşeni).
- Not: Bu **iç (admin) menü**; public "Pazarlama sayfaları"ndan (marketing-redesign) ayrıdır.

## Ekran akışı (iki katman)

### Katman 1 — Fırsat Kategorileri
Havuz ürünleri (removedAt IS NULL, işleme alınmamış) **kategoriye** göre gruplanır. Her kategori kartı:
- Ürün sayısı
- Hedef marjı taşıyan ürün oranı (%)
- Ortalama kâr % (yaklaşık, SQL)
- **Veri kalitesi** skoru (görsel/GTIN/kategori/marka/açıklama tamlığı ortalaması)
- **Potansiyel toplam kâr** (yaklaşık)
- **Fırsat skoru** → kartlar buna göre sıralı

Kategori kartına tıkla → Katman 2 (o kategori seçili).

### Katman 2 — Potansiyel Ürünler grid
Seçili kategorinin ürünleri **Satılabilirlik Skoru**na göre sıralı DataGrid:
- Kolonlar: görsel · ürün adı · tedarikçi · ham/₺ fiyat · **skor** (rozet) · birim kâr (₺ / %) · stok · veri kalitesi
- Filtreler: mevcut havuz filtreleri (marka, fiyat, stok, tedarikçi…) + **hedef marj** girişi
- Satır seçimi (checkbox) + toplu aksiyon çubuğu
- Üstte **projeksiyon özeti**: seçili/uygun ürün sayısı, ort. marj, **toplam potansiyel kâr** + dürüstlük notu (aşağıda)

## Satılabilirlik Skoru (0–100, v1 — sıfır ek maliyet)

SQL ifadesiyle, ranking/sayfalama için sunucu tarafında hesaplanır. **Ağırlıklar kullanıcı tarafından panelden ayarlanabilir** (aşağıya bakınız); skor SQL'i bu ağırlıkları bağlı parametre olarak alır.

| Bileşen | Varsayılan ağırlık | Kaynak / mantık |
|---|---|---|
| Kâr potansiyeli | 35 | Hedef marj sonrası birim net kâr eşiği (yaklaşık: `priceConverted × hedefMarj`) |
| Veri kalitesi | 25 | görsel var + GTIN var + kategori var + marka var + açıklama dolu (her biri puan) |
| Stok istikrarı | 20 | `feed_product_history`: son N okumada stok > 0 oranı |
| Fiyat istikrarı | 10 | `feed_product_history`: fiyat oynaklığı düşükse puan |
| Negatif bayraklar (ceza) | KDV yok −10 · kategori yok −10 · barkod yok −5 | Nihai skordan düşülür |

### Ayarlanabilir ağırlıklar (panelden)
- **Depolama:** `tenants.settings.opportunityWeights` (JSON) — `manual-sync.ts`'in `tenant.settings.manualSync` deseniyle aynı → **migration yok**.
- **Şekil:** `{ profit, dataQuality, stockStability, priceStability, penaltyNoVat, penaltyNoCategory, penaltyNoBarcode }`. Kayıt yoksa yukarıdaki varsayılanlar kullanılır.
- **Normalizasyon:** 4 pozitif ağırlık, hesaplama anında **100'e normalize** edilir → kullanıcı "kâr 35 yerine 30" gibi herhangi bir sayı girebilir, toplamın 100 olması şart değil (göreli önem). Cezalar sabit puan düşer.
- **UI:** Potansiyel Ürünler sayfasında bir **"Skor Ağırlıkları"** paneli (dişli/aç-kapa). Kaydırıcı/sayı girişleri + "Kaydet" + "Varsayılana dön". Kaydedince liste yeni ağırlıklarla yeniden sıralanır (kullanıcı zamanla kendi oranını kalibre eder).
- **Server:** `getOpportunityWeights(tenantId)` / `updateOpportunityWeights(tenantId, weights)` (tenant.settings üzerinden).

## Hedef marj + projeksiyon — dürüstlük sınırı

- Kullanıcı mağaza geneli tek bir **hedef marj** (tip + değer: %/₺/×) girer.
- Sistem: kaç ürün bu marjı taşıyor, birim kâr dağılımı, **toplam potansiyel kâr**.
- ⚠️ **Önemli:** Talep/pazar verisi henüz yok → bu rakam "garanti ciro/satış" değil, **birim-başı potansiyel kâr toplamı**dır. Ekranda açık bir bilgi notuyla belirtilir. Gerçek pazar fiyatı karşılaştırması **v2**'de barkodla gelir.

### Hesaplama katmanı (performans)
- **Katman 1 kategori metrikleri (agregasyon):** milyonlarca satırda TS fiyat motorunu çalıştırmak pahalı → **yaklaşık SQL** kullan: potansiyel satış ≈ `priceConverted × (1 + hedefMarj%)`, potansiyel kâr ≈ `priceConverted × hedefMarj%`. (İskonto/kur nüansları yaklaşıktır; kart metriği olarak yeterli.)
- **Katman 2 birim ürün:** sayfalı ve az satır → mevcut **`computeMscPricing`** (TS) ile hassas kâr gösterilebilir (MscGrid'deki `rowPricing` deseni).

Bu ayrım spec'te net: kartlar yaklaşık, ürün satırı hassas.

## "Mağaza Kur" aksiyonu — mevcut altyapıyı zincirler

Yeni bir yayın/dönüştürme mantığı **icat edilmez**; var olan iki toplu işlem zincirlenir:
1. `bulkConvertToMsc(ids)` → seçili havuz ürünlerini MSC yapar. **Ek:** hedef marj (tip+değer) parametresi eklenir; oluşturulan MSC'ler bu marjla açılır. (Mevcut imza yalnız `ids` alıyor → genişletilecek.)
2. `bulkPublishManual(ids, channelId)` → oluşan MSC'leri seçilen **mevcut WooCommerce kanalına** toplu yayınlar.

Akış: **Kur** butonu → modal (hedef marj onayı + kanal seçimi: bağlı Woo siteleri) → convert → publish → sonuç toast (`N MSC oluşturuldu, M yayınlandı`).

## Veri modeli

**Migration YOK.** Her şey mevcut tablolardan anlık hesaplanır:
- `feed_products` (+ `supplier_feeds` join) — ürünler, kategori, fiyat, veri alanları
- `feed_product_history` — stok/fiyat istikrarı sinyalleri
- `master_stock_cards` — işleme alınmışları hariç tutmak için leftJoin (mevcut `notConverted` deseni)

### Eklenecek DB fonksiyonları (`packages/db/src/`)
- `getOpportunityWeights(tenantId)` / `updateOpportunityWeights(tenantId, weights)` → `tenant.settings.opportunityWeights` (manual-sync deseni). Kayıt yoksa varsayılan döner.
- `getOpportunityCategories(tenantId, { targetMarginType, targetMarginValue, weights })` → kategori bazlı metrik + fırsat skoru listesi (yaklaşık SQL, ağırlıklar parametre).
- `listPotentialProductsPage(tenantId, query)` → skorla sıralı ürün sayfası (mevcut `listAllFeedProductsPage`/`poolConds` genişletilerek veya yeni fonksiyon; skor SQL ifadesi ağırlık parametreleriyle eklenir, `sort=score` desteklenir).
- Skor SQL ifadesi paylaşılan bir helper'a çıkarılır (kategori agregasyonu + ürün listesi aynı formülü kullansın).

### Eklenecek/değişecek server action'lar (`apps/web/.../marketing/opportunities/`)
- `fetchOpportunityCategories(targetMargin)`
- `fetchPotentialProductsPage(query)`
- `fetchOpportunityWeights()` / `saveOpportunityWeights(weights)` (ağırlık paneli)
- `bulkConvertToMsc` imzasına hedef marj eklentisi (mevcut dosyada).

## Dokunulacak dosyalar (tahmini)
- `packages/db/src/opportunities.ts` (yeni: skor helper + fırsat sorguları + ağırlık get/update) — veya `feeds-products.ts` içine
- `packages/db/src/index.ts` (export)
- `apps/web/src/app/(with-layout)/marketing/opportunities/{page.tsx, OpportunitiesClient.tsx, ScoreWeightsPanel.tsx, actions.ts}`
- `apps/web/src/app/(with-layout)/feeds/products/mscActions.ts` (`bulkConvertToMsc` hedef marj eklentisi)
- `apps/web/src/components/layout/nav-data.ts` (Pazarlama grubu + Potansiyel Ürünler)

## Sınır durumlar
- Kategorisi boş ürünler → "Kategorisiz" kovası (ayrı grup veya hariç; planda netleşir — öneri: "Kategorisiz" olarak göster).
- Geçmişi olmayan ürün (yeni) → stok/fiyat istikrarı sinyali nötr puan alır (cezalandırma yok).
- Hedef marjı hiçbir ürün taşımıyorsa → boş durum + "marjı düşür" ipucu.
- Yabancı para/iskontolu ürünler → kart metriğinde yaklaşık, ürün satırında hassas.
- Zaten işleme alınmış ürünler havuz görünümünden hariç (mevcut `msc:"not"` deseni).

## Test / doğrulama notları
- Skor ve fırsat sorguları için küçük veri setiyle mantık kontrolü (stok 0/>0, veri eksik/tam, marj taşıyan/taşımayan).
- "Mağaza Kur" akışı convert+publish'i zincirlediği için mevcut toplu işlemlerin sözleşmesine dokunmadan çalışmalı.
- Kullanıcı testi yapar (proje kuralı: izinsiz tarayıcı testi yok).

## Açık soru
Yok — kanal kararı (a: mevcut Woo sitesi seçimi) verildi; skor ağırlıkları v1'de gömülü.
