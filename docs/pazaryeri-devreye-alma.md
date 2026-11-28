# Pazaryeri devreye alma — Trendyol + Hepsiburada (denetim 2026-11-28)

Kaynak: Trendyol TR dokümanları (developers.trendyol.com/docs, 188 sayfa; `/v3.0` = Uluslararası, KULLANMA),
Hepsiburada resmi portal (403 → Wayback arşivi, 2025–Mayıs 2026; küçük farklar olabilir). N11 kapsam dışı.

## Doğrulanmış durum
- Prod Trendyol kanalı `testMode=true` + test satıcısı (4 haneli id) → stage gateway → Cloudflare 403 (stage IP beyaz liste ister).
  Aynı kimlik prod'da 401. Prod IP izni GEREKMEZ. Gerçek kimlik: Satıcı Paneli > Hesap Bilgilerim > Entegrasyon Bilgileri (yalnız ana kullanıcı).
- Trendyol Ürün V1 ve sipariş v1 (`/order/sellers/{id}/orders`) **15 Ekim 2026'dan beri kullanım dışı** (doküman). Bizim kod hâlâ V1.
- Trendyol fiyat/stok yolu dokümanda `/inventory/sellers/{id}/products/price-and-inventory`; biz `/product/sellers/…` çağırıyoruz.

## Hata / risk listesi (önem sırası)
1. TY fiyat/stok yolu yanlış + ürün başına tek istek (≤1000 toplu, 50 istek/10 sn, 429 yönetimi yok, aynı gövde 15 dk içinde reddedilir).
2. TY ürün açma/filtre/özellik V1 → `/v2/products`, `/product/categories/{id}/attributes` + `/values`, kargo `cargoProviders` kodları (`/product/lookup/cargo-providers`).
3. TY batch durum sözlüğü yanlış (doküman `IN_PROGRESS|COMPLETED`, öğe `SUCCESS|FAILED`); onay (approved/unapproved + ret nedeni) hiç izlenmiyor.
4. TY siparişler v1 + 30 gün aralık (doküman ≤14 gün, ≤1 ay geçmiş); alanlar `packageTotalPrice`, `lineUnitPrice`, `lineId`; Invoiced'da `params.invoiceNumber`.
5. HB fiyat/stok sonucu hiç doğrulanmıyor (listing upload id'si MPOP durum ucuna soruluyor; doğru: `/listings/merchantid/{mid}/price-uploads/id/{id}` vb.); en çok 5 bekleyen yükleme → toplu `inventory-uploads`.
6. HB siparişler: `/orders` satır satır kalem döner (siparişe gruplanmıyor), yalnız paketlenmemişler; `/packages`, shipped/delivered/cancelled/claims okunmuyor; otomatik paketlemede hiç sipariş görünmez.
7. HB ürün durumu `importStatus` alanına bakıyor (dokümanda `productStatus`); `variantAttributes` atlanıyor; kategori listesi ilk 2000 ile sınırlı.
8. Durum etiketleri (HB: Open/Packaged/InTransit/Delivered/ClaimCreated/Cancelled*; TY: Awaiting işlenmez).
9. User-Agent: entegratör olarak `"{sellerId} - PivoXML"` (şu an SelfIntegration).

## Faz planı
- **Faz 1 (S/M):** TY fiyat/stok yolu + toplu gönderim + 429 bekleme; HB toplu inventory upload + sonuç doğrulama. Gerçek kimlikle 1 üründe deneme.
  + Mağaza aynası (0201): pazaryerindeki tüm ürünler panelde (Trendyol 2.489 ürün, 25 istek ≈ 6 sn), 30 dk'da bir tazelenir; pazaryeri detay sayfası yeniden düzenlendi.
- **Faz 2 (M):** TY siparişler v2 (14 günlük pencereler, alan eşlemesi); HB siparişleri gruplama + paket/kargo/teslim/iptal okumaları.
- **Faz 3 (L):** TY ürün açma V2 + onay takibi (ret nedenleri panelde); HB productStatus + variantAttributes + kategori sayfalama.
- **Faz 4 (M):** Sipariş işlemleri (TY Picking→Invoiced+fatura no/link; HB paketle, fatura linki, iptal).
- **Faz 5 (S/M):** Buybox → Rakip Fiyat Takibi "Sıralama" (TY `buybox-information` ≤10 barkod: buyboxOrder/buyboxPrice/second/third; HB `buybox-orders`).
- Sonra: iadeler, webhook, finans/gerçek komisyon, soru-cevap.

Ham doküman kopyaları denetim sırasında scratchpad'e indirildi (kalıcı değil); gerekirse yeniden indir: `https://developers.trendyol.com/llms.txt`.
