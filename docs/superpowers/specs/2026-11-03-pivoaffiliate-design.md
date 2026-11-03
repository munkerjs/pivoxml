# PivoAffiliate — affiliate mağaza teması ve Mağaza Kurucu desteği

Tarih: 2026-11-03 · Durum: tasarım onaylandı (mimari + güvenli mod), uygulama Faz 1'den başlıyor.

> **Güncelleme (2026-11-03, tema 1.0.0):** "Pivomart alt teması" mimarisi bırakıldı. PivoAffiliate artık **kendi başına çalışan
> ana temadır** (blog/inceleme düzeni, Pivomart bağımlılığı yok); ayar/paket/önizleme eklentinin `/pivoaffiliate/*` uçlarıyla.
> Aşağıdaki veri sözleşmesi ve güvenli mod kuralları geçerli; mimari/dosya yapısı için `wordpress/pivoaffiliate/CLAUDE.md`.

## Amaç

PivoXML'de Affiliate Marketing modülüyle toplanan Amazon ürünlerini, Pivomart'a benzeyen ama satış yerine Amazon'a
yönlendiren mağaza sitelerinde yayınlamak. Ziyaretçi "Amazon'dan satın al" butonuna tıklar ve kullanıcının Amazon
Ortaklık kimliğiyle (`?tag=`) Amazon'a gider. Ürün detay sayfası ürünü baştan sona anlatan, karar verdiren bir
inceleme sayfasıdır (Pivomart'taki gibi bir satış sayfası değil).

## Alınan kararlar

1. **Mimari: Pivomart alt teması.** `wordpress/pivoaffiliate/` (`Template: pivomart`). Header/footer kurucu, vitrinler,
   arşiv, arama, SEO, hız ve ayar paneli Pivomart'tan gelir; PivoAffiliate yalnız affiliate'e özgü parçaları ekler.
   Pivomart düzeltmeleri affiliate sitelerine otomatik gelir. Mevcut `pivomart-child` (Lider) etkilenmez.
2. **Güvenli mod (Amazon Ortaklık sözleşmesi + telif):**
   - Amazon müşteri yorumları **birebir yayınlanmaz**. Sitedeki tüm yorum/özet içeriği AI ile üretilmiş özgün metindir
     (girdisi: Amazon AI özeti, seçili yorumlar, ürün bilgisi).
   - **Fiyat gösterilmez.** Buton "Amazon'da fiyatı gör / Amazon'dan satın al". Amazon puanı ve yorum sayısı da gösterilmez.
   - Her sayfada Amazon'un istediği açıklama: "Bir Amazon ortağı olarak uygun alışverişlerden kazanç sağlıyoruz."
   - Affiliate bağlantıları `rel="sponsored nofollow noopener"`, yeni sekme.
   - Açık risk (kullanıcıya bildirildi): ürün görselleri/videoları Amazon'dan alınıyor. Sözleşme görselleri yalnız resmi
     yollarla (API/SiteStripe) izinli sayar. Faz 1 görselleri kullanır; videolar tema ayarıyla açılır (varsayılan açık,
     yayın tarafında gönderilip gönderilmeyeceği seçilebilir). İleride Görsel Stüdyosu ile özgün görsel seçeneği.
3. **Google Merchant feed'i affiliate sitesinde kapalı** (satış/ödeme yok; harici ürün Merchant'ta satıcı ürünü değildir).

## Alt projeler (sıra)

| Faz | Kapsam | Çıktı |
|---|---|---|
| 1 | PivoAffiliate teması | Alt tema + yeni ürün detayı + kart butonu + sepetsiz yapı + açıklama; zip paketi |
| 2 | Yayınlar | `affiliate_products` → WooCommerce **harici (external) ürün** + `_pa_*` metaları; kategori/marka; güncelleme/kaldırma |
| 3 | AI içerik (İçerikler) | Ürün başına özgün içerik paketi: karar özeti, öne çıkanlar, artı/eksi, uzun inceleme, SSS, kimler için |
| 4 | Mağaza Kurucu affiliate modu | Sihirbazda "Affiliate mağaza" seçeneği: affiliate ürün seçimi, sepet/ödeme/kargo adımları yok, affiliate yasal sayfaları, PivoAffiliate kurulumu |

Faz 2'nin yazdığı veri sözleşmesi (aşağıda) Faz 1'de sabitlenir; tema verisi olmayan bölümü sessizce gizler.

## Faz 1 — tema tasarımı

### Dosya yapısı

```
wordpress/pivoaffiliate/
  style.css                  Template: pivomart, Version
  functions.php              PA_VERSION, PA_DIR, PA_URI; inc/ yükler
  inc/
    data.php                 _pa_* metalarını okuyan saf yardımcılar (pa_get_highlights … JSON çözümü, boşsa [])
    shop.php                 sepetsiz yapı: sepet/ödeme/hesap yönlendirme, header sepet/hesap gizleme, Merchant feed kapalı
    links.php                harici ürün linklerine rel/target, buton metni, kart butonu
    disclosure.php           ortaklık açıklaması (buton altı + footer), ayar metni
    schema.php               Product JSON-LD'den offers/aggregateRating çıkar (fiyat yok)
    assets.php               Pivomart pm_asset_files filtresiyle tek pakete CSS/JS ekler
  woocommerce/
    content-single-product.php   yeni detay iskeleti (WooCommerce kancaları korunur)
  parts/                     detay bölümleri: hero, highlights, pros-cons, review, specs, faq, videos, sticky-cta
  assets/src/pa.css, pa.js   → assets/dist/pa.min.css, pa.min.js (esbuild, Pivomart build.mjs ile aynı yöntem)
  screenshot.png
```

### Pivomart'ta gereken tek değişiklik

`inc/core/Assets.php::paths()` sonucuna filtre: `apply_filters( 'pm_asset_files', $files, $ext, $ids )`. Alt tema kendi
CSS/JS'ini Pivomart'ın sayfa başına **tek paketine** ekler ("sayfa başına tek CSS + tek JS" kuralı korunur).
Pivomart sürümü 3 yerde artar, `pivoxml-entegrasyon.md` §9'a not.

### Ürün detay sayfası (yukarıdan aşağı)

1. **Üst blok (iki sütun; mobilde tek):** solda Pivomart galerisi (`pm_product_gallery`, video varsa ilk karede oynat
   simgesi). Sağda: kategori/marka satırı, başlık, **karar özeti** (`_pa_verdict`, 2–3 cümle), "Kimler için" etiketleri
   (`_pa_best_for`), birincil buton **"Amazon'dan satın al"** (+ Amazon logosu yok, metin), altında "Fiyatı ve teslimatı
   Amazon'da görün" notu, ortaklık açıklaması (küçük), son güncelleme tarihi (`_pa_updated`).
2. **Öne çıkanlar:** 3–8 kart (`_pa_highlights`: başlık, olumlu/karışık/olumsuz durumu, kısa özgün metin). Sayı/yüzde yok.
3. **Artılar / Eksiler:** iki sütun liste (`_pa_pros`, `_pa_cons`).
4. **İnceleme:** ürün açıklaması (`post_content`, Faz 3'te AI'ın A'dan Z'ye inceleme yazısı); içindekiler (H2'lerden).
5. **Teknik özellikler:** tablo (`_pa_specs`).
6. **Videolar:** `_pa_videos` (mp4 → `<video>`; m3u8 → poster + Amazon'da izle bağlantısı; ayarla kapatılabilir).
7. **SSS:** `_pa_faq` (details/summary; FAQPage JSON-LD).
8. **Benzer ürünler:** Pivomart `pm_part_related` (aynı kategori).
9. **Mobil yapışkan çubuk:** küçük görsel + kısa ad + "Amazon'da gör"; üst buton görünürken gizli (IntersectionObserver).

Boş bölüm hiç basılmaz. Mevcut Pivomart parçaları (birlikte alınanlar, alternatifler, sekmeler, son bakılanlar,
adet/sepete ekle, kargo/iade sözleri) detayda kullanılmaz.

### Ürün kartı ve liste

Harici ürünlerde WooCommerce zaten `add_to_cart_url = product_url` üretir. `woocommerce_loop_add_to_cart_link` filtresiyle
`target="_blank" rel="sponsored nofollow noopener"` ve kısa metin ("Amazon'da gör"). Fiyat alanı boştur (güvenli mod).

### Sepetsiz yapı

Sepet/ödeme sayfaları ana sayfaya 302; header'daki sepet/hesap/favori çekmeceleri gizli (Pivomart header öğeleri
`pm_header_items` ya da gövde sınıfı + CSS); `woocommerce_is_purchasable` false. Hesap/üyelik kapalı.

### Veri sözleşmesi (Faz 2 yazar, Faz 1 okur)

| Meta | Tür | Anlam |
|---|---|---|
| WooCommerce `product_type=external`, `product_url`, `button_text` | — | Takip kimlikli Amazon linki, buton metni |
| `_pa_asin`, `_pa_marketplace` | string | ASIN, `amazon.com` vb. |
| `_pa_verdict` | string | 2–3 cümlelik karar özeti |
| `_pa_best_for` | JSON string[] | "Kimler için" etiketleri |
| `_pa_highlights` | JSON {title, tone: positive\|mixed\|negative, text}[] | Öne çıkanlar |
| `_pa_pros`, `_pa_cons` | JSON string[] | Artılar / eksiler |
| `_pa_specs` | JSON {name, value}[] | Teknik özellikler |
| `_pa_videos` | JSON {url, thumb?, title?}[] | Ürün videoları |
| `_pa_faq` | JSON {q, a}[] | SSS |
| `_pa_updated` | ISO tarih | Son veri güncellemesi |
| `_vst_brand` | string | Marka (Pivomart sözleşmesiyle aynı) |
| post_content | HTML | Uzun inceleme yazısı |

### Dil (site dili Mağaza Kurucu'da seçilir)

- Kullanıcı kararı: tema dili site kurulurken seçilir; içerik (Faz 3) aynı dilde üretilir; buton metinleri ayardan.
- Pivomart'ın sitede görünen metinleri tek kayıttan gelir (`pm_texts()`, `inc/texts/*.php`, ~300 anahtar, varsayılan TR) ve
  `pm_texts` filtresi + yönetici geçersiz kılması (`texts.<anahtar>`) vardır. PivoAffiliate dil paketi bu filtreyle
  varsayılanları değiştirir; Pivomart koduna dokunulmaz.
- Paketler: `lang/tr.php`, `lang/en.php` (Faz 1). Dil seçimi `pa.lang` ayarı; yoksa WordPress dili (`get_locale()`).
  Pakette olmayan anahtar → İngilizce paketi → Pivomart Türkçe varsayılanı.
- Diğer diller (de/es/fr/it/nl/pl/sv/pt/ja/ar): Mağaza Kurucu (Faz 4) metin kaydını AI ile çevirip Pivomart "Metinler"e
  (`texts.*`) yazar; WordPress dili de seçilen dile ayarlanır (WooCommerce/WordPress çekirdek çevirileri).
- Sepet/ödeme/hesap metinleri affiliate sitesinde görünmediği için çevrilmesi gerekmez.

### Ayarlar (Pivomart ayar paneline alt tema bölümü)

Dil, buton metni, kart buton metni, ortaklık açıklama metni, videoları göster, güncelleme tarihini göster. Metin
varsayılanları dil paketinden gelir; yönetici değiştirebilir.

### Doğrulama

- PHP birim testi: `inc/data.php` JSON çözümleyicileri (bozuk/boş meta → []).
- Yerel Pivomart ortamında (dev/docker, localhost:8090) PivoAffiliate etkin, örnek harici ürünle detay sayfası
  masaüstü (~1400 px) ve mobil (375 px) ölçümü; konsol/PHP hatası yok; sepet/ödeme yönlendirmesi; kart butonu rel/target.
- `bash scripts/build-pivoaffiliate.sh` → `apps/web/public/wp/pivoaffiliate-<v>.zip`.

## Kapsam dışı (Faz 1)

Yayın (Faz 2), AI içerik üretimi (Faz 3), Mağaza Kurucu (Faz 4), Shopify, tıklama istatistikleri.

## Ek (tema 1.1.0, panel migration 0192): Etsy / eBay + "aynı ürün birden çok platformda"

- Veri kaynağı: Etsy Open API v3 ve eBay Browse API (resmi; HTML kazıma YOK). Ortaklık: Etsy → Awin `cread.php`, eBay →
  `itemAffiliateWebUrl` ya da EPN parametreleri. Fiyat kaydedilir, sitede gösterilmez.
- Model: `affiliate_products.primary_id` — teklif ürünü ana ürüne bağlanır (tek düzey, elle; öneriler yalnız liste). Ana ürün TEK inceleme
  sayfasıdır; teklifler yalnız platform + ortaklık bağlantısı + tıklama.
- Sözleşme: `_pa_offers` JSON [{platform, label, marketplace, url, click?, unavailable?}], ana teklif ilk; `external_url` + `_pa_click` ana
  teklif (eski tema yalnız ana düğmeyi gösterir). Tema: hero ana düğme + "Diğer platformlar", "Nereden alınır" bölümü, mobil çubuk ana
  teklif; Amazon teklifi varsa Amazon'un zorunlu açıklama cümlesi (+ başka platform varsa genel cümle).
- Tıklama teklif/platform başına (`affiliate_clicks.offer_id`, `platform`).
