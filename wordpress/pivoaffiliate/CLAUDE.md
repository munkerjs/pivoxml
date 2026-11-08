# CLAUDE.md — PivoAffiliate (affiliate inceleme / blog teması)

**1.0.0'dan itibaren KENDİ BAŞINA çalışan ana tema** (alt tema DEĞİL; Pivomart gerekmez, Pivomart'a kod ya da çalışma zamanı
bağımlılığı YOK). 0.1.x Pivomart alt temasıydı; aynı klasör adı (`pivoaffiliate`) korunur, eski ayarlar ilk etkinleştirmede bir kez
devralınır (`inc/migrate.php`). Tasarım dili (Inter yerel font, renk/yarıçap belirteçleri, kart gölgeleri) Pivomart'tan esinlidir.
İlk tasarım: `docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md` (alt tema mimarisi bölümü artık geçersiz; veri sözleşmesi geçerli).

## Ne yapar

Amazon / Etsy / eBay … ürünleri PivoXML'den WooCommerce **harici (external) ürün** olarak gelir ve **blog yazısı gibi** yayınlanır
(satış sayfası DEĞİL):
- **Ürün sayfası** `woocommerce/single-product.php` → `parts/`: hero (galeri + başlık, marka/kategori, kısa karar, "kimler için",
  platform bağlantısı, not, ortaklık açıklaması, güncelleme tarihi) → "Bu sayfada" gezinmesi (≥1100 px) → highlights ("Kullanıcılar ne
  diyor": yorum ÖZETİ) → pros-cons → review (`post_content`, H2'ler gezinmede) → compare (aynı en özel kategoriden ≤3 ürün, ortak
  `_pa_specs`; `pa_compare_rows`) → specs → videos → offers ("Nereden alınır", ≥1.1.0, yalnız birden çok teklifte) → faq (+FAQPage)
  → related → sticky-cta (mobil, ANA teklif). Boş veri → bölüm yok.
- **Çok platform (≥1.1.0)**: aynı ürün Amazon + Etsy + eBay'de olabilir → TEK inceleme sayfası, her platform için ayrı düğme. Hero'da
  ana düğme + "Diğer platformlar:" kısa listesi; düğme metni Amazon'da "{platform_dan} satın al" (`pa_buy`), diğerlerinde
  "{platform_da} gör" (`pa_offer_view`). Satışta olmayan teklif (`unavailable`) gizlenir (hepsi öyleyse ana kalır). Saf mantık
  `inc/core/offers.php` (`pa_clean_offers`, `pa_offers_resolve`, `pa_offer_text_key`, `pa_disclosure_keys`); `pa_product_data`
  → `$d['offers']` (ilk = ana) + `$d['offer']`; `pa_buy_link` ana teklifi, `pa_offer_link` tek teklifi basar. `$d['url']`/`$d['click']`
  ürünün KENDİ bağlantısı olarak kalır (videolar "platformda izle").
- **Header (≥1.2.0, Pivomart varsayılan header'ından uyarlandı; sepet/hesap YOK)** `header.php`: [duyuru çubuğu `header.topbar`] →
  logo (H1 DEĞİL) + geniş arama + Blog / Tüm Kategoriler bağlantıları → koyu çubukta "Tüm Kategoriler" mega menü (üst → alt
  kategori; CSS hover/focus + JS tıklama) + ana menü. Mobil: çekmece `#pa-drawer` (ana menü + kategoriler details) + arama satırı.
  Kategori ağacı `pa_cat_tree()` (`inc/catalog.php`, transient; nesil `pa_cache_ver` ürün/kategori kaydında artar).
- **Ana sayfa (≥1.2.0)** `front-page.php` → `inc/home.php` `pa_home_<anahtar>()`; sıra/görünürlük `home.sections` ("hero,cats,…",
  ayar türü `order`, `pa_home_sections()`): hero (TEK H1 = hero başlığı; giriş slaytı + öne çıkan ürün slaytları + yan 2 kutu;
  `home.hero_image` varsa giriş slaytının görseli), cats (yuvarlak kategori şeridi), featured (`home.layout` editorial|grid|compact),
  tabs (en yeni / öne çıkan / ilk N kategori; önceden çizilmiş paneller), banners (`home.banner1..3_*`, başlığı boş = gizli), latest,
  brands (`_vst_brand` sayıları → `?marka=`), posts, content (statik ön sayfa içeriği), trust (dil paketindeki doğrulanabilir ifadeler;
  vaat YOK). Hero gizliyse görünmez H1 basılır. Aynı ürün sayfada tekrarlanmaz (`pa_home_seen`).
- **Listeler (≥1.2.0)** `woocommerce/archive-product.php`: H1 + açıklama bandı, sol süzgeç (`pa_list_sidebar`: alt kategoriler, marka
  `_vst_brand`, platform `_pa_platform`; GET `marka`/`platform`/`sirala`=new|old|az → pre_get_posts; süzgeçli sayfa noindex), araç
  çubuğu (sayı, sıralama, ızgara/liste — localStorage), kartlar H2, CollectionPage/ItemList JSON-LD. Ürünler sayfasının ilk sayfasında
  kategori dizini (`archive.directory`). **Tüm kategoriler** = sayfa şablonu `template-categories.php` (header bağlantısı ilk böyle sayfaya,
  yoksa Ürünler sayfasına). **Arama** `search.php` aynı düzen (İncelemeler / Blog yazıları H2). **blog** `index.php` / `single.php`, `page.php`.
- **Videolar (≥1.2.0)** `parts/videos.php`: Amazon tarzı — solda 16:9 oynatıcı, sağda "Bu ürünün videoları" listesi (mobilde altta yatay);
  ilk video bölüm görünür olunca SESSİZ otomatik (`product.video_autoplay`; prefers-reduced-motion'da asla); YouTube iframe yalnız
  görünürken/seçilince; m3u8 → Safari'de yerel `<video>`, diğerlerinde "platformda izle". Tek videoda liste yok.
- **SEO (≥1.2.0)**: Product `additionalProperty` (teknik özellikler PropertyValue; `pa_jsonld_properties`), görünür "Son güncelleme"
  `<time datetime>` (= Article dateModified kaynağı), tablolarda `<caption>` + `th scope`. Kart başlık seviyesi `pa_product_card(…, $hl)`.
- **Panel**: Site > Tasarım > "PivoAffiliate Teması" (`PivoaffiliateCard.tsx` + `pivoaffiliateActions.ts`) formu temanın şemasından çizer
  (`GET /pivoaffiliate` schema+settings) → yeni ayar alanı panelde kendiliğinden görünür; `order` türü sıra/görünürlük listesi.
- **Vitrin tasarımı (≥1.3.0, Unimart "electronics" demosunun DÜZENİnden esinli — kod/görsel kopyası YOK)**: sekme başlıklı kutular
  (`pa_box_head` + `.pa-box`; kenar çubuğu `.pa-tabbox`), katlanmış köşe (`.pa-fold` / `.pa-hcard::before` / `.pa-promo::before`:
  CSS mask katmanları, köşe genişliği `--fw` cqw → maskeyi taşıyanın ebeveyni `container-type: inline-size`), pastel vitrin kutuları
  (`.pa-tint-0..4`), yuvarlak "İncele" düğmesi (`pa_round_cta`). Header: üst çubuk (popüler kategoriler | `header.topbar` metni) +
  kategori seçimli arama (`pa_search_form(…, true)` → `product_cat`) + ikonlu iki satırlı bağlantılar + `--pa-accent` renginde kategori
  çubuğu. Ana sayfa bölüm anahtarları DEĞİŞMEDİ (kayıtlı `home.sections` bozulmasın), görünümleri yenilendi: hero = yan yana 2 kaydırmalı
  kart (ilki H1'li giriş kartı, görsel yoksa ürün kolajı); cats = kategori kutuları (ilk 3 alt kategori) + yanında Banner 1 ya da
  "Haftanın incelemesi"; featured = büyük kutu + 2 küçük; tabs = hap sekmeler; banners = ayarlı Banner 2/3, yoksa geniş ürün vitrini;
  latest = "Bu haftanın öne çıkanları" (2 sütun küçük kart + büyük vitrin); brands = kutu ızgara; trust = kartlar. Küçük katalogda
  gösterilmemiş ürün kalmazsa bölüm boş kalmaz (ürünler yeniden kullanılır). Kartlar: gri görsel alanı + platform rozeti, mavi kategori,
  marka, tam genişlik "İncelemeyi oku" + altta platform bağlantısı (`pa_product_card`), küçük satır kartı `pa_mini_card`, blog kartı
  `pa_post_card` (katlanmış görsel + hap düğme). Blog yazısı + inceleme sayfasının hero ALTI = blog düzeni `.pa-blog` (solda içerik,
  sağda yapışkan `pa_sidebar`: "Bu sayfada" + son incelemeler + son yazılar + kategoriler). Listeler: renkli başlık bandı + sayı hapı,
  yuvarlak kategori şeridi `pa_cat_circles`, süzgeçler sekme kutuda. Footer: marka renginde arama şeridi (bülten DEĞİL) + açık sütunlar.
  Kategori ağacında görsel yoksa kategorideki bir incelemenin görseli (`pa_cat_product_thumb`).
- **1.4.0 — reklam, ayarlar, hız**: **Reklam (AdSense)** `inc/ads.php` + saf `inc/core/ads.php` (`pa_ads_inject`: yalnız ÜST DÜZEY
  `</p>` sonrası, son paragraftan sonra değil, en çok 2): alanlar `pa_ad_slots()` (header, home_top/middle/bottom, list_top/infeed/bottom,
  product_top/content/bottom, post_top/content/bottom, sidebar, footer) → kod `ads.slot_<anahtar>` (alan türü `code`). Google kuralları:
  etiket yalnız "Reklamlar", sayfa başına `ads.max`, metin içi reklam `ads.min_words` altında yok, liste içi reklam kart DEĞİL tam
  genişlik ayrı satır, menü/düğmelere bitişik değil, pop-up/yenileme/büyük yapışkan yok. Yer önceden ayrılır (`--pa-ad-h`), `ads.lazy`
  → kod `<template>`te, pa.js alan yaklaşınca canlandırır; adsbygoogle.js TEK kez (birim kodundaki yükleyici atılır). `/ads.txt` = `ads.ads_txt`.
  **Ölçüm/özel kod/hız** `inc/head.php`: GA4/GTM/Clarity/Meta Pixel + doğrulama meta (kimlikler şemada `pattern` ile), `measure.delay` →
  `type="text/plain" data-pa-delay` (pa.js ilk etkileşim / 4 sn); `code.css|head|body|footer`; Speculation Rules (`speed.prefetch`), oEmbed
  kaldırma, wc-blocks CSS süzme, `wp_img_tag_add_auto_sizes` KAPALI (sizes=auto + 3000px intrinsic boyut tembel görselleri taşırıyordu).
  **Şema** yeni türler: `code` (ham; CSS'te `</style` etkisiz; yönetim ekranında yalnız unfiltered_html), `stamp` (gizli; `cache.flush`
  → `pa_cache_bump`), `pattern`; bölüm `kind`: texts (her dil anahtarı alan, yer tutucu = varsayılan; `pa_settings_fields` bunları
  ATLAR) | cache | backup (panel dışa/içe aktarma; WP yönetiminde JSON metni). Boş sayı = varsayılan. Yeni bölümler: Mağaza bilgileri
  (Organization JSON-LD + footer iletişim), Footer (sosyal, telif), Ürün kartı ve listeler (oran, sığdır/doldur, zemin, düğme, satır,
  sütun → gövde sınıfları `pa-c-*` + `pa_layout_css`), Ürün sayfası (`product.sections` sıra, galeri tarafı), Blog ("Bu yazıdaki ürünler" =
  içerikteki `[pa_product]`/`[pa_compare]` kimlikleri `pa_shortcode_product_ids`), Reklam, Ölçüm, Hız, Özel kod, Önbellek, Metinler,
  Yedekle/Taşı. **Hız**: katlanmış köşe artık CSS mask DEĞİL (kutuda taşan ::before sekme, görselde sayfa zemini renginde tek ::before),
  mix-blend-mode / container query / `:has()` YOK; vitrin otomatik kaydırması yalnız görünürken, kaydırma olayı rAF ile. Tüm ürün görsel
  kutuları 1:1, görsel `object-fit: contain` ile kutuya sığar. Header aramasında kategori seçimi KALDIRILDI.
- **1.5.0 — blog yazısı yeni tasarım** (`single.php`, `pa.css` sonu): gri sayfa zemini, başlık bandı `.pa-posthero` (kategori hapı, H1, özet, tarih, sağda SIĞDIRILAN kapak; varsayılan kategori gizli), beyaz kart `.pa-postcard`. PivoXML yazı sınıfları (`pa-summary`, `pa-specs`, `pa-ctable`, `pa-cta`) burada biçimlenir; "A / B" başlıklı artı-eksi listeleri `pa_prose_procon` ile yan yana kutu olur. Yorumlar ayrı kart.
- **1.6.0 — Pinterest'e kaydet**: blog yazısı sonunda düğme (`single.php`, `.pa-pinit`, ayar `blog.pin_button`, metin `pin_it`); yalnız yazılarda.
- **Blog kısa kodları**: `[pa_product id="…"]` (ürün kutusu), `[pa_compare ids="…,…"]` (karşılaştırma tablosu).
- **Satışsız**: `woocommerce_is_purchasable` false, fiyat HTML boş, sepet/ödeme/hesap → ana sayfa, Woo stil/betikleri kaldırılır.

## Güvenli mod (Amazon Ortaklık sözleşmesi + Google Merchant/yanlış beyan) — KIRMA
- Fiyat, puan yıldızı, yorum sayısı, birebir müşteri yorumu GÖSTERİLMEZ. "Kullanıcılar ne diyor" özgün ÖZETtir (not metniyle belirtilir).
- Yapısal veri: Article + `about` → Product (ad/marka/görsel/ASIN). `offers` / `aggregateRating` / `review` YOK; Woo'nun Product şeması kapalı.
- Ortaklık bağlantıları: yeni sekme, `rel="sponsored nofollow noopener"`, `data-pa-click` (yalnız https `_pa_click`) → `pa.js` sendBeacon.
- Ortaklık açıklaması her sayfada (footer) + ürün sayfasında: yalnız Amazon teklifi → Amazon'un zorunlu cümlesi (`pa_disclosure_amazon`);
  Amazon + başka platform → Amazon cümlesi + genel cümle; Amazon yok → genel cümle (`pa_disclosure`). Footer'daki Amazon cümlesi `disclosure.amazon` ayarıyla (varsayılan açık).

## Veri sözleşmesi (PivoXML yazar: `apps/web/src/lib/affiliate/publishPayload.ts`)
Woo `type=external`, `external_url` (kimlikli bağlantı), `button_text` boş, fiyat boş. Metalar: `_pa_asin`, `_pa_marketplace`
(ör. amazon.com.tr), `_pa_platform` (amazon|etsy|ebay…; yoksa alan adından), `_pa_verdict`, `_pa_best_for` (JSON string[]),
`_pa_highlights` (JSON {title, tone: positive|mixed|negative, text}[]), `_pa_pros`, `_pa_cons` (JSON string[]), `_pa_specs`
(JSON {name, value}[]), `_pa_videos` (JSON {url, thumb?, title?}[]), `_pa_faq` (JSON {q, a}[]), `_pa_updated` (ISO), `_pa_click`
(imzalı https sayaç adresi), `_pa_unavailable` ("1"), `_vst_brand`, `_pa_offers` (≥1.1.0; JSON [{platform, label, marketplace, url,
click?, unavailable?}] — ana teklif ilk; yoksa `external_url` tek teklif sayılır; her teklifin `click`'i teklif başına imzalı sayaç). SEO: `_pm_seo_title|_pm_seo_desc|_pm_seo_noindex|_pm_seo_og_*|
_pm_seo_image` (post + term; eklentinin seo arka ucu "pivomart" bu temada da). Temizleme `inc/core/data.php` (bozuk/boş → []).

## Yapı
```
style.css functions.php (PA_VERSION) inc/bootstrap.php
inc/core/        SAF, WordPress'siz birim testli: data, platform (ad + Türkçe ekler), offers (çok platform teklifleri), settings (şema/varsayılan/temizleme/belirteç CSS),
                 i18n (paketler, yer tutucu), content (içindekiler, karşılaştırma, kırpma, JSON-LD), package (Mağaza Kurucu paketi doğrulama)
inc/*.php        WP bağlantıları: options (pa_settings_update), texts (pa_t/pa_tp), setup, icons (satır içi Tabler SVG), assets, woo,
                 product (pa_product_data, pa_buy_link), template-tags (kartlar, yol, sayfalama, arama), seo, maintenance (+önizleme
                 belirteci), package (pa_apply_package), shortcodes, migrate, admin (Görünüm → PivoAffiliate)
parts/           ürün sayfası bölümleri ($d = pa_product_data, $args)
lang/en.php      KAYNAK metin paketi (anahtar listesi); tr.php aynı anahtarlar. Yeni metin = iki pakete anahtar (koda metin gömme).
assets/src → assets/dist (tek CSS + tek JS, esbuild); assets/fonts (Inter, OFL)
tests/           php tests/run.php ("kalan: 0")
dev/             ayrı yerel docker ortamı (:8092) + örnek ürünler + REST denetimi
```

## Kurallar
- Her çıktı kaçışlı; JS'te kullanıcı verisi yalnız öznitelik/textContent; jQuery yok; sayfa başına tek CSS (`pa.css` + satır içi
  belirteçler) + tek JS (`pa.js`, defer). Blok stilleri yalnız blok içeren tekil içerikte.
- Ayar eklerken: `inc/core/settings.php` şeması + varsayılan (test her alanın varsayılanının geçerli olduğunu denetler).
- Metinler `{yer_tutucu}`; platform: `{platform}`, Türkçede `{platform_dan}` / `{platform_da}`. tr/en yer tutucu kümeleri eşleşmeli (test).
- Yeni platform: `pa_platforms()` (ad + Türkçe ekli biçimler) + panelde `affiliatePlatformKey` listesi.
- Eklenti ayar/paket uçları temanın fonksiyonlarını çağırır (`pa_settings_update`, `pa_apply_package`, `pa_preview_token_new`,
  `pa_settings_schema`, `pa_settings`, `pa_text_keys`) — adlarını değiştirme (eklenti `class-vst-pivoaffiliate.php`).

## Komutlar
```bash
npm ci && node build.mjs              # assets/src → assets/dist (yalnız derleme aracı)
php tests/run.php                     # "kalan: 0"
bash ../../scripts/build-pivoaffiliate.sh   # sürüm denetimi + build + php -l + test + themeTexts.en.generated.json + zip → apps/web/public/wp/
cd dev && docker compose up -d && bash install.sh   # http://localhost:8092 (Pivomart ortamından AYRI)
docker compose run --rm cli eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/rest-check.php
```
Sürüm 3 yerde: `style.css` Version, `functions.php` PA_VERSION, `apps/web/src/lib/storefront/theme.ts` PIVOAFFILIATE_THEME_VERSION.
Sitelere dağıtım: Mağaza Kurucu affiliate modunun "provision" adımı (`/provision`, switch_theme). Siteleri yalnız kullanıcı isteyince güncelle.
