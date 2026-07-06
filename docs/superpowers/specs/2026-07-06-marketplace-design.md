# Pazaryeri (Marketplace) Entegrasyonu — Dinamik Tasarım

**Tarih:** 2026-07-06 (gece, otonom) · **İlk sağlayıcı:** Trendyol · **Gelecek:** Hepsiburada, Amazon, N11

## Amaç
MSC'deki bir ürünü site (Woo/Smart) gibi pazaryerine de yayınlamak; pazaryeri ürünlerini ve
siparişlerini yönetmek. Tek merkez: MSC → istediğin kanala dağıt (kullanıcının vizyonu).

## Mimari Karar: Pazaryeri = Kanal + Adaptör Deseni
Hafızadaki plana uygun (`channels-woocommerce`: "3. altyapı gelince ChannelAdapter'a terfi"):
- **Pazaryerleri `channels` tablosunda yaşar** (`channel_type` enum'a `trendyol` eklenir).
  Böylece `msc_publications`, fiyat motoru, updateFields kapıları, repricing — hepsi bedavaya reuse.
- **`apps/web/src/lib/marketplace/`**: `types.ts` (MarketplaceAdapter arayüzü), `registry.ts`
  (key→adapter map + `isMarketplace(type)`), `trendyol/client.ts` + `trendyol/adapter.ts`.
  **Yeni pazaryeri = yeni adaptör dosyası + registry satırı + enum değeri.** Çekirdek değişmez.
- UI ayrımı: `/channels` yalnız site kanalları (kind=site), `/marketplaces` yalnız pazaryeri
  kanalları (kind=marketplace). "Aktif Siteler" (MSC yayını) HEPSİNİ listeler.

## MarketplaceAdapter arayüzü
`testConnection, searchCategories, fetchCategoryAttributes, searchBrands, publishProduct,
updatePriceStock, getBatchStatus, fetchProducts, fetchOrders` — hepsi `ChannelCredentials` alır
(oturumsuz; worker'dan da çağrılabilir).

## Trendyol istemcisi
- Base: prod `https://api.trendyol.com/sapigw` · stage `https://stageapi.trendyol.com/stagesapigw`
  (kullanıcının stage endpoint şeması; apigw göçü gerekirse TEK dosya değişir).
- Auth: `Basic base64(apiKey:apiSecret)` + `User-Agent: {sellerId} - SelfIntegration`.
- Kimlik: channels.consumerKey=apiKey, consumerSecretEnc=apiSecret (şifreli), sellerId (yeni kolon),
  testMode (yeni kolon, stage'i seçer).
- Uçlar: kategoriler `/product-categories` (ağaç), nitelikler `/product-categories/{id}/attributes`,
  markalar `/brands?` + `/brands/by-name?name=`, ürünler `/suppliers/{sid}/products`,
  ürün oluştur `POST /suppliers/{sid}/v2/products` → batchRequestId,
  fiyat+stok `POST /suppliers/{sid}/products/price-and-inventory`,
  batch durumu `/suppliers/{sid}/products/batch-requests/{id}`,
  siparişler `/suppliers/{sid}/orders?startDate&endDate&page&size&status`.

## Yayın (İşlem Bekleyenler → Trendyol)
PublishModal'a marketplace dalı: kategori arama (yol etiketli), **zorunlu kategori nitelikleri**
(değer listesi → select; allowCustom → metin), marka arama (by-name → brandId), kargo firması
(statik id listesi), barkod (varsayılan msc.barcode/sku), fiyat önizleme (motor: KDV dahil satış),
stok. Kaydet → `POST v2/products` → `mp_batch_id` saklanır → "Durumu Sorgula" batch sonucu →
başarılıysa yayın `published`. Fiyat/stok senkronu publishCore'a marketplace dalı ile eklenir
(`price-and-inventory`; barcode=externalSku).

## Şema (migration 0074)
- `channel_type` += 'trendyol'; `channels` += `seller_id text`, `test_mode boolean`.
- `msc_publications` += `mp_attributes jsonb`, `mp_batch_id text`, `cargo_company_id integer`.
  (barkod = mevcut `external_sku`, kategori/marka = mevcut `category_id/brand_id`.)

## UI
- Nav grubu **Pazaryeri**: "Pazaryerlerim" (/marketplaces) + "Trendyol ile Başla"
  (/marketplaces/connect/trendyol).
- `/marketplaces`: bağlı pazaryerleri + sağlayıcı kartları (Trendyol aktif; Hepsiburada/Amazon/N11
  "Yakında" rozetli — registry'den beslenir).
- `/marketplaces/connect/trendyol`: ad, Stage (test) anahtarı, Satıcı ID, API Key/Secret,
  Bağlantıyı Test Et, Kaydet.
- `/marketplaces/[id]`: sekmeler — Ürünler (Trendyol'daki liste, salt-okunur v1), Siparişler
  (tarih/durum filtreli liste, salt-okunur v1), Ayarlar (kimlik + sil).

## v1 kapsam DIŞI (sonraki turlar)
Sipariş durum güncelleme (paket onay/fatura), webhook, varyantlı ürün, otomatik sipariş cron'u,
Hepsiburada/Amazon/N11 adaptörleri (iskelet hazır).

## Doğrulama planı
tsc baseline; adapter URL/auth üretimi birim testi; stage ucuna anahtarsız istek → 401 (uç şekli
doğru) smoke; UI akışları kullanıcı stage API anahtarlarını girince canlı test edilecek (panel
girişi gerektirir — anahtarlar sabah kullanıcıdan).
