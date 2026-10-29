# Pivomart — Bileşen Tabanlı Hızlı WooCommerce Teması (Parça 1: Tema Temeli) — Tasarım

- Tarih: 2026-10-30
- Durum: Onaylandı (yön), belge kullanıcı incelemesinde
- İlk hedef site: liderkirtasiye.com.tr (Woodmart + Elementor yerine)
- Sonraki: aynı tema, farklı demoyla faksfotokopi.com ve istenen diğer siteler

## 1. Amaç

Woodmart + Elementor kombinasyonu Lider'de önbelleksiz sayfayı ~2,8 sn'de üretiyor, sayfa başına
80+ CSS ve 80+ JS yüklüyor. Hedef: **1 saniyenin altında açılan**, Unimart'tan esinlenen modern
görünümlü, **bileşen tabanlı** (sonradan sürekli yeni bileşen eklenebilen), **çok demolu** kendi
WooCommerce temamız. Siteler aynı görünmesin: her site bir demodan başlayıp kendi düzenini kurar.

Unimart (html.getunimart.com) yalnızca **ilham** kaynağıdır: kodu, görselleri, dosyaları
kopyalanmaz; düzen fikirleri ve özellik listesi alınır. Woodmart da yalnızca "Lider'in kullandığı
özellikler listesi" olarak referanstır; kodu kopyalanmaz.

## 2. Kararlar

| Konu | Karar |
| --- | --- |
| Temel | Sıfırdan kendi tema (Velocity teması kullanıcı tarafından beğenilmedi, temel alınmaz) |
| Ad / önek | **Pivomart** — slug `pivomart`, PHP önek `pm_`, CSS önek `pm-`, metin alanı `pivomart` |
| Tema türü | Klasik PHP tema (blok/FSE değil); WooCommerce şablon geçersiz kılmaları minimumda |
| Düzenleyici | **Kendi sürükle-bırak ızgara düzenleyicimiz** (Parça 2) — yalnız yönetim panelinde çalışır |
| Ön yüz JS | Vanilla JS, framework yok, tema kodu jQuery kullanmaz |
| Elementor | Bağımlı değil; Elementor ile yapılmış sayfalar çalışmaya devam eder |
| Demolar | Demo = JSON paket (ayarlar + düzenler); Parça 1'de yalnız "lider" ön ayarı + CLI ile yükleme |
| Dil | Kaynak metinler Türkçe, `__()` ile sarılı |
| Geliştirme | Yerelde Docker WordPress; Lider ürün kataloğu kopyası (müşteri/sipariş verisi YOK) |
| PHP | ≥ 8.1 (sunucu 8.3) |

## 3. Büyük resim (parçalar)

1. **Tema temeli + bileşen sistemi** (bu belge): bileşen sözleşmesi, düzen modeli, render ve
   önbellek, varlık paketleme, tasarım belirteçleri, header/footer/kart/kategori/ürün/sepet/ödeme/
   hesap bileşenleri, ayar ekranı, yerel geliştirme ortamı, "lider" ön ayarı.
2. **Sürükle-bırak düzenleyici**: 12 sütunlu ızgara, bileşen kütüphanesi, şemadan üretilen ayar
   paneli, canlı önizleme (iframe), revizyonlar. Parça 1'in JSON düzen modelini düzenler.
3. **Demo sistemi + demolar**: demo galerisi, tek tıkla yükleme (öncesinde otomatik yedek),
   dışa/içe aktarma; Kırtasiye, Toner & Baskı, Elektronik, Minimal vb.
4. **Lider geçişi**: Woodmart widget'lı sayfaların taşınması, favorilerin taşınması, sunucuda
   şifreli test sitesi, hız ölçümü, canlıya alma (Woodmart'a tek tık dönüş korunur).
5. **faksfotokopi**: farklı demoyla kurulum.

Parça 1'in veri modeli Parça 2 ve 3'ü taşıyacak şekilde tasarlanır; bu parçalarda model değişmez,
yalnız üzerine arayüz eklenir.

## 4. Mimari

### 4.1 Depo ve dizin yapısı

```
~/Projects/pivomart/
  theme/pivomart/                 ← WordPress'e kurulan tema (zip'lenen kısım)
    style.css  functions.php  index.php  header.php  footer.php  page.php  single.php
    404.php  search.php  woocommerce.php
    inc/
      core/        bootstrap, registry, schema (alan tipleri + temizleme), layout (doğrulama),
                   render, cache, assets (paketleme), settings, tokens, icons, cli
      woo/         WooCommerce kancaları, ajax uçları (mini sepet, sepete ekle), filtreler
      compat/      pivoxml.php, pivosearch.php, seopress.php, gtm4wp.php, elementor.php, litespeed.php
      admin/       ayar ekranı (şemadan üretilen form), düzen JSON içe/dışa aktarma (geçici)
      rest/        pivomart/v1 uçları (hızlı görünüm, karşılaştırma, favori senkronu)
    components/<id>/
      component.json             manifest (ad, kategori, varyantlar, alan şeması, varsayılanlar,
                                 önbellek politikası, varlıklar)
      render.php                 ortak hazırlık; varyant şablonunu çağırır
      variants/<varyant>.php     işaretleme (HTML) — yalnız kaçışlı çıktı
      style.css  script.js       (opsiyonel) bileşene özel, `.pm-c-<id>` kapsamlı
    assets/
      src/ base.css base.js      belirteçler, reset, ızgara, tipografi, düğme/form, çekmece, yardımcılar
      dist/                      esbuild çıktısı (minify) — tema bununla yayınlanır
      fonts/                     kendi sunucumuzdan Inter (değişken, latin + latin-ext, woff2)
      icons.svg                  tek SVG sprite (Tabler, MIT), `<use href>` ile
    presets/lider/               settings.json + layouts/*.json (Lider ön ayarı)
  dev/                           Docker ortamı + betikler (katalog içe aktarma, ölçüm)
  tests/                         PHPUnit (saf fonksiyonlar), Playwright (uçtan uca), perf
  docs/superpowers/{specs,plans}
  package.json                   esbuild + playwright
```

### 4.2 Bileşen sözleşmesi

Her bileşen bir klasördür; **manifest JSON'dur**, böylece aynı tanımı PHP (render + temizleme) ve
Parça 2'deki düzenleyici (JS) okur.

```json
{
  "id": "product-showcase",
  "title": "Ürün vitrini",
  "category": "content",            // layout | header | footer | shop | product | content
  "variants": [ {"id": "grid", "title": "Izgara"}, {"id": "carousel", "title": "Kaydırmalı"},
                {"id": "tabs", "title": "Sekmeli"} ],
  "fields": [
    {"key": "title", "type": "text", "label": "Başlık", "default": "Çok satanlar"},
    {"key": "source", "type": "product_source", "label": "Ürünler",
     "default": {"type": "best_selling", "limit": 10}},
    {"key": "card", "type": "select", "label": "Kart stili", "options": "@card_variants"}
  ],
  "cache": {"ttl": 3600, "vary": ["products"]},
  "assets": {"css": true, "js": true}
}
```

- **Kayıt (registry):** `components/*/component.json` dosyaları okunur, doğrulanır ve sonuç
  (tema sürümüne bağlı) önbelleğe alınır. Geçersiz manifest bileşeni devre dışı bırakır ve yönetim
  panelinde uyarı gösterir; site çökmez.
- **Render:** `pm_render_component( $item, $ctx )` → props temizlenir (4.3) → `render.php` →
  `variants/<v>.php`. Bileşenler ham veri değil, temizlenmiş props alır.
- **Yeni bileşen eklemek** = yeni klasör. Çekirdek koda dokunulmaz. "Yarın bir gün sürekli bileşen
  ekleyebilmek" bu sözleşmenin amacıdır.

### 4.3 Alan tipleri ve temizleme (tek merkez)

`text`, `textarea`, `richtext` (wp_kses_post), `number` (min/max), `toggle`, `select` (izinli
liste), `color` (hex veya izinli belirteç adı), `image` (ek ID, var olan ek olmalı), `link`
({url: yalnız http(s) veya göreli, label, new_tab}), `icon` (sprite'taki adlar), `menu` (var olan
menü ID), `term` (taksonomi + ID), `product_source` ({type: latest | best_selling | on_sale |
featured | category | brand | tag | ids | upsells | cross_sells | related, term, ids, limit ≤ 24,
orderby}), `repeater` (alt alanlar, min/max adet).

- Kaydederken **ve** render ederken şemadan temizlenir; bilinmeyen anahtarlar atılır.
- Çıktıda her zaman bağlama göre kaçış: `esc_html`, `esc_attr`, `esc_url`, `wp_kses_post`.

### 4.4 Düzen (layout) modeli

```json
{
  "schema": 1,
  "sections": [
    {
      "id": "s1",
      "settings": {"container": "boxed", "bg": {"color": "surface"}, "pad": {"t": "md", "b": "md"},
                   "gap": "md", "hide": {"sm": false}},
      "items": [
        {"id": "i1", "c": "hero-slider", "v": "split", "p": { }, "span": {"lg": 8, "md": 12, "sm": 12},
         "rows": {"lg": 2}},
        {"id": "i2", "c": "banner", "v": "overlay", "p": { }, "span": {"lg": 4, "md": 6, "sm": 12}},
        {"id": "i3", "c": "banner", "v": "overlay", "p": { }, "span": {"lg": 4, "md": 6, "sm": 12}}
      ]
    }
  ]
}
```

- Bölüm (section) = 12 sütunlu CSS Grid. Öğe = bileşen + varyant + props + kırılım başına sütun
  (`lg` ≥ 1024, `md` ≥ 640, `sm` < 640) ve satır genişliği; `grid-auto-flow: dense`. Böylece
  "solda 8 sütun slider, sağda alt alta iki banner" gibi ızgara düzenleri iç içe yapı gerekmeden
  kurulur.
- Izgara sınıfları sabit ve önceden üretilmiş (`pm-span-lg-8` vb.); satır içi stil yok.
- **Doğrulayıcı:** bilinmeyen bileşen/varyant düşer, sayılar sınırlanır, kimlikler
  `[a-z0-9-]` olur, en fazla 40 bölüm ve bölüm başına 24 öğe.

### 4.5 Şablon yuvaları ve saklama

- Düzenler `pm_layout` özel yazı türünde saklanır: `post_content` = düzen JSON'u, meta `_pm_slot`.
  WordPress revizyonları açık olur, böylece geçmiş ve geri alma bedavaya gelir.
- Yuvalar: `home` (ön sayfa), `archive_top` / `archive_bottom` (ürün listesi sayfalarının
  üstü/altı), `product_bottom` (ürün sayfası altı), `page:<ID>` (sayfaya özel düzen), `campaign:<slug>`.
- Header, footer, ürün kartı, kategori sayfası gövdesi ve ürün sayfası gövdesi Parça 1'de
  **"yapısal bileşenler"**dir: tek bileşen + varyant + props, global ayarlardan seçilir. Bunların
  da parça parça düzenlenmesi gerekirse sonradan aynı model üzerine eklenir.
- Global ayarlar `pm_settings` seçeneğinde (autoload) tutulur: belirteçler, yapısal bileşen
  seçimleri ve props'ları.

### 4.6 Render hattı ve önbellek

1. Şablon → ilgili yuvanın düzeni yüklenir (nesne önbelleği; Lider'de Redis).
2. Her bölüm render edilir. Bileşen `cache.ttl > 0` ise HTML parçası nesne önbelleğine yazılır.
   Anahtar şunlardan oluşur: düzen kimliği + değişiklik zamanı, öğe kimliği, tema sürümü ve
   **içerik sürümü**.
3. İçerik sürümü artışları:
   - `products`: ürün kaydı/stok/fiyat değişimi
   - `terms`: kategori/marka değişimi
   - `menus`: menü kaydı
   - `settings`: ayar kaydı
4. Parça önbelleği **yalnız misafir ziyaretçide** kullanılır. Girişli kullanıcıda her şey canlı
   render edilir (rol bazlı fiyat ve kişisel veri sızmasın diye).
5. Kişisel parçalar hiçbir zaman sunucu HTML'ine konmaz: sepet sayısı, mini sepet, favori sayısı
   istemci tarafında doldurulur. Böylece LiteSpeed sayfa önbelleği güvenle kullanılır.
6. Mega menü: ilk iki seviye sunucuda render edilip önbelleğe alınır (SEO bağlantıları). Derin
   seviyeler statik bir JSON dosyasına (`uploads/pivomart/cache/menu-<id>-<sürüm>.json`, PHP'siz
   servis edilir) yazılır ve menü açılınca istemci tarafında kurulur. Mobil kategori menüsü de
   aynı JSON'u kullanır. Lider'deki 782 öğelik menü her sayfanın DOM'unu şişirmez.

### 4.7 Varlık (CSS/JS) paketleme — "sayfa başına 1 CSS + 1 JS"

- Düzen veri olduğu için, **head basılmadan önce** sayfada hangi bileşenlerin kullanılacağı
  bilinir: yuvalar + yapısal bileşenler.
- Paket anahtarı = sıralı bileşen kimlikleri + tema sürümünün sha1'i. Paket yoksa
  `uploads/pivomart/cache/<anahtar>.css|js` dosyası `base` + bileşen dosyaları birleştirilerek
  yazılır ve enqueue edilir. Dosya adı yalnız hash'tir, sabit önbellek başlıklarıyla servis edilir.
- uploads yazılamazsa tek tek dosyalara geri düşülür.
- JS `defer` ile yüklenir; bileşen JS'leri `data-pm-c` öznitelikleriyle kendini başlatır
  (görünür olunca, IntersectionObserver ile).
- İlk ekrandaki ana görsel (LCP) `fetchpriority="high"` ve lazy değil; diğer görseller
  `loading="lazy"`, width/height ve srcset ile.
- Font: Inter değişken woff2 preload. Google Fonts isteği yok.
- WooCommerce'in kendi varlıkları yalnız gerektiği yerde yüklenir:
  - `wc-cart-fragments` hiçbir yerde yüklenmez.
  - jQuery ve WooCommerce JS'i ödeme, sepet ve varyasyonlu ürün sayfalarında kalır.
  - Blok kütüphanesi CSS'i, kullanılmayan sayfalarda kaldırılır.

### 4.8 Tasarım belirteçleri

CSS değişkenleri: `--pm-primary`, `--pm-secondary`, `--pm-text`, `--pm-muted`, `--pm-surface`,
`--pm-surface-2`, `--pm-border`, `--pm-success`, `--pm-danger`, `--pm-radius`, `--pm-radius-lg`,
`--pm-font`, `--pm-font-head`, `--pm-container` (Lider: 1600px), boşluk ölçeği `--pm-space-*`.
Ayarlardan gelir, head'de tek küçük satır içi `:root{…}` bloğu olarak basılır. Demolar farklılığı
önce bunlarla, sonra varyant seçimleriyle sağlar.

### 4.9 Yönetim ekranı (Parça 1 kapsamı)

"Pivomart" menüsü şu bölümlerden oluşur:
- **Ayarlar:** sekmeler — Marka (logo, favicon), Renk & Yazı, Header, Footer, Ürün kartı,
  Kategori sayfası, Ürün sayfası, Sepet & Ödeme, Mobil, Gelişmiş. Form alan şemasından otomatik
  üretilir; Parça 2'deki ayar paneli aynı üreteci kullanır. Logo için WordPress medya seçici
  kullanılır.
- **Düzenler:** liste, JSON içe/dışa aktarma. Bu geçici bir yöneticilik aracıdır; Parça 2'de
  sürükle-bırak düzenleyiciyle değiştirilir.
- **Önbelleği temizle** düğmesi.

Tüm kayıtlar `edit_theme_options` yetkisi ve nonce ister. CLI: `wp pivomart preset apply <ad>`,
`wp pivomart cache flush`.

## 5. Bileşen kataloğu (Parça 1)

**Yapısal**
- `header`: varyantlar `search-center` (logo · kategori seçmeli büyük arama · ikonlar; altında
  "Tüm Kategoriler" + ana menü çubuğu — Lider varsayılanı), `two-row`, `compact`. Üst duyuru
  şeridi, Topbar menüsü, yapışkan header (kaydırınca küçülür), hesap/favori/sepet ikonları
  (sayılar istemcide). Mega menü: dikey "Tüm Kategoriler" ve yatay ana menü.
- `mobile-chrome`: mobil header, soldan açılan menü (Kategoriler / Menü sekmeleri), **alt
  gezinme çubuğu** (Lider: Ana sayfa, Kategoriler, Favoriler, Sepet, Hesabım).
- `footer`: varyantlar `columns` (4–5 sütun: kurumsal, menüler, iletişim, sosyal, ödeme
  logoları), `centered`, `minimal`. Alt şerit: telif + yasal bağlantılar.
- `product-card`: varyantlar `bordered` (Lider: kenarlı ızgara, beyaz zemin), `classic`,
  `minimal`, `list`.
  - **Görsel ve rozetler:** üzerine gelince ikinci görsel; rozetler: indirim %, Yeni (N gün),
    Stokta yok, Öne çıkan.
  - **Bilgi:** marka, başlık (2 satır), puan, fiyat (eski/yeni).
  - **Eylemler:** sepete ekle (basit üründe AJAX, varyasyonluda "Seçenekler"), favori,
    karşılaştır, hızlı görünüm.
  - **Uyumluluk:** WooCommerce döngü kancaları (`woocommerce_before_shop_loop_item` …
    `woocommerce_after_shop_loop_item`) çağrılır; GTM4WP ve PivoXML bunlara bağlanır.
- `archive-body`: kategori/marka/etiket/mağaza/arama listeleri.
  - **Kenar çubuğu filtreleri:** alt kategoriler, marka, fiyat aralığı, stok, öznitelikler.
    Varyantlar: `sidebar-left` (Lider), `offcanvas`, `top`.
  - **Araç çubuğu:** sonuç sayısı, sıralama, sayfa başına, ızgara/liste.
  - **Hızlı filtre etiketleri** (İndirimde, Çok Satan, Yeni) ve aktif filtre çipleri ("Temizle").
  - **Sayfalama:** numaralı ya da "Daha fazla yükle".
  - **Kategori başlığı:** ad, alt kategori çipleri, açıklama (Lider'de listenin altında).
- `product-body`: ürün sayfası.
  - **Galeri** (varyantlar `thumbs-bottom` — Lider, `thumbs-left`, `grid`): kaydırma, kendi hafif
    yakınlaştırmamız, tam ekran görüntüleyici, video desteği.
  - **Özet:**
    - başlık, marka (logolu), puan, SKU
    - fiyat ve indirim; satış bitiş geri sayımı (opsiyonel)
    - stok durumu; stok çubuğu (opsiyonel)
    - kısa açıklama, adet + sepete ekle
    - favori / karşılaştır / paylaş
    - PivoXML tahmini teslimat ve min. adet
    - güven kutuları (kargo, iade, güvenli ödeme)
  - **Sekmeler/akordeon:** Açıklama, Ek bilgiler, Yorumlar (puan özeti).
  - **Yapışkan sepete ekle çubuğu** (masaüstü + mobil).
  - **"Bu Ürünün Alternatifleri"** (`alternatives` bileşeni):
    - kaynak: ürünün **Yukarı satışlar** listesi
    - boşsa aynı marka **ve** aynı alt kategoriden stokta olan ürünlerle otomatik doldurulur (en
      fazla 6); o da yetmezse yalnız aynı alt kategoriden
    - satır görünümü: görsel, kategori, başlık, puan, fiyat, tek tıkla "Ekle"
    - kullanıcının seçtikleri her zaman önce gelir
  - **"Sıkça Birlikte Alınanlar"** (`bought-together`):
    - kaynak: **Çapraz satışlar**
    - onay kutularıyla seçim, toplam fiyat, "Hepsini sepete ekle"
    - boşsa bölüm görünmez
  - **Benzer ürünler** (ilgili ürünler, kaydırmalı) ve **son gezilenler** (localStorage, sunucu
    yükü yok).
- `cart-drawer`: sağdan açılan mini sepet.
  - adet artır/azalt, sil
  - ücretsiz kargo ilerleme çubuğu (eşik WooCommerce/PivoXML ayarından)
  - "Sepete git" / "Ödeme"
  - veri kaynağı: hafif `?wc-ajax=pm_mini_cart` JSON ucu; istemcide `textContent` ile
    güvenli şekilde basılır
- `cart-page`, `checkout-page`, `account-pages`: WooCommerce klasik şablonları korunur, görünüm
  temadan gelir; adım göstergesi Sepet → Ödeme → Tamamlandı. Ödeme formunun yapısı değişmez
  (Havale + Tosla ve PivoXML ödeme alanı kuralları olduğu gibi çalışır). Sepet sayfasında
  çapraz satış önerileri.

**İçerik (ana sayfa ve sayfa düzenleri)**
- `hero-slider`: `split` (metin + görsel), `full`, `cards` (Unimart'taki iki kartlı yapı);
  otomatik oynatma, kendi hafif kaydırıcımız (CSS scroll-snap + küçük JS).
- `banner`: `overlay`, `side-text`, `minimal`; görsel, başlık, alt başlık, düğme, bağlantı.
- `category-showcase`: `circle`, `box`, `bento`, `chips`; kategori seçimi veya alt kategoriler.
- `product-showcase`: `grid`, `carousel`, `tabs`; kaynak `product_source`, kart stili seçimi.
- `deal-countdown`: tek ürün ya da ürün listesi + geri sayım.
- `brand-strip`: markalar (Woo marka logoları), kaydırmalı.
- `trust-boxes`: ikon + başlık + metin (kargo, iade, güvenli ödeme, destek).
- `marquee`: kayan duyuru şeridi (Lider ana sayfasında var).
- `rich-text`, `image-text`, `html` (yalnız `unfiltered_html` yetkisi olan yönetici kaydedebilir),
  `spacer`.
- `product-listing`: kampanya sayfaları için (Fırsat Ürünleri / Çok Satanlar / Yeni Ürünler),
  filtreli tam liste.
- `contact`: iletişim bilgileri; harita tıklayınca yüklenir; form nonce + bal küpü + hız sınırı
  ile `wp_mail`. PivoXML'in iletişim formu varsa o tercih edilir.
- `cookie-notice`: çerez bilgi şeridi ve politika bağlantısı (Lider'de açık).

**Hızlı görünüm, karşılaştırma, favoriler**
- **Hızlı görünüm:** REST `pivomart/v1/quick-view/<id>` sunucuda kaçışlı HTML parçası döner;
  modal içinde gösterilir.
- **Karşılaştırma:** localStorage. Karşılaştırma sayfası REST'ten güvenli JSON alıp tabloyu
  kurar. Lider'de varsayılan kapalı.
- **Favoriler:** misafirde localStorage. Girişli kullanıcıda kullanıcı metasına REST ile
  senkronlanır (nonce + yetki). Favoriler sayfası mevcut "Favoriler" (ID 175) sayfasına bağlanır.
  Woodmart'taki eski favori listelerinin taşınması Parça 4'tedir.

## 6. WooCommerce entegrasyonu

- `woocommerce.php` + minimum geçersiz kılma: `content-product.php` kart bileşenine yönlendirir.
  Diğer şablonlar kancalarla düzenlenir. Böylece WooCommerce güncellemelerinde kırılma riski
  düşük kalır.
- Filtreler WooCommerce'in kendi sorgu parametreleriyle çalışır (`filter_<öznitelik>`,
  `min_price`/`max_price`, `product_brand`, `stock_status`). URL'ler paylaşılabilir ve
  önbelleklenebilir. Sayımlar WooCommerce'in öznitelik arama tablosundan yapılır ve önbelleğe
  alınır.
- AJAX gezinme: aynı URL `pm_partial=1` ile istenir, sunucu yalnız liste + filtre bölgelerini
  döner, `history.pushState` ile adres güncellenir. JS yoksa normal bağlantılar çalışır.
- Sepete ekleme: WooCommerce'in standart `?wc-ajax=add_to_cart` ucu kullanılır (nonce gerekmez,
  önbellekli sayfalarda güvenle çalışır, `woocommerce_add_to_cart` kancaları ve GTM olayları
  tetiklenir). jQuery sayfada varsa `added_to_cart` olayı da tetiklenir.
- Sepet sayısı: `woocommerce_items_in_cart` çerezi varsa mini sepet ucu çağrılır; yoksa hiçbir
  istek atılmaz.
- Adresler değişmez: ürün `/urun`, kategori `/kategori`, etiket `/etiket`, sayfalar aynı.

## 7. Uyumluluk

- **PivoXML (velocity-storefront):**
  - min. adet / adet adımı, fiyat sor, paket ürün, tahmini teslimat, ücretsiz kargo, sözleşmeler,
    sipariş takip kısa kodu, canlı kupon, ödeme alanı kuralları ve Merchant politikası çalışmaya
    devam eder.
  - Eklentinin `get_template() === 'woodmart'` / `'velocity-theme'` diye ayrıştığı yerler
    (ücretsiz kargo çubuğu, teslimat çift basımı) için `inc/compat/pivoxml.php` + gerekirse
    eklentiye küçük, geriye uyumlu bir tanıma eklenir. Eklenti velocity deposunda ayrı sürümlenir;
    değişiklik o deponun yayın sürecine uyar.
- **Pivosearch:** header arama kutusu standart `form[role=search] input[name=s]` olur. Widget
  oraya bağlanır, JS kapalıyken WordPress ürün araması çalışır.
- **SEOPress:** başlık/meta/şema eklentiden gelir. Tema `title-tag` desteği verir; ekmek kırıntısı
  SEOPress varsa ondan, yoksa WooCommerce'ten gelir. Başlık hiyerarşisi: sayfa başına bir `h1`.
- **GTM4WP:** standart WooCommerce döngü ve sepet kancaları korunur (bkz. 6).
- **LiteSpeed Cache:** sayfa önbelleği uyumlu; kişisel parçalar istemcide. LiteSpeed'in CSS/JS
  birleştirme ayarlarına ihtiyaç kalmaz.
- **Elementor:** Elementor ile düzenlenmiş sayfalar `page.php` içinde tam genişlik çalışır;
  Elementor varlıkları yalnız o sayfalarda yüklenir.

## 8. Yerel geliştirme ortamı (Docker)

- `dev/docker-compose.yml`, proje adı `pivomart-dev`, adres `http://localhost:8090`. Servisler:
  - `mariadb:11.4`
  - `wordpress:php8.3-apache`
  - `redis:7` (nesne önbelleği)
  - `wordpress:cli`
- Bağlamalar:
  - `theme/pivomart` → `wp-content/themes/pivomart`
  - `~/Projects/velocity/wordpress/velocity-storefront` → eklenti (salt okunur)
- Karşılaştırma için Lider'deki aynı sürümler sunucudan kopyalanır: WooCommerce, Elementor,
  pro-elements, Woodmart + woodmart-core, SEOPress, GTM4WP. Aynı veride iki tema yan yana
  ölçülür.
- **Katalog içe aktarma** (`dev/import-catalog.sh`): sunucuda geçici bir veritabanına yalnız
  katalog tabloları/satırları kopyalanır, dışa aktarılır, geçici DB silinir; dosya yerelde içe
  alınır.
  - **Alınanlar:**
    - ürünler ve varyasyonlar, ürün ekleri, sayfalar, yazılar, menüler, `cms_block` /
      `woodmart_layout` ve bunların metaları
    - terimler (kategoriler, markalar, etiketler, öznitelikler)
    - `woocommerce_attribute_taxonomies`, `wc_product_meta_lookup`, `wc_product_attributes_lookup`
  - **Asla alınmayanlar:** kullanıcılar, kullanıcı metaları, siparişler (HPOS ve eski),
    yorumlar/değerlendirmeler, oturumlar, loglar, `options` tablosu. Ayarlar sıfırdan kurulur;
    yalnız gerekli WooCommerce ayarları (para birimi, kalıcı bağlantılar, sayfa kimlikleri)
    betikle ayarlanır. Böylece yerele hiçbir sır ve kişisel veri gelmez.
- **Görseller:** 29 GB uploads kopyalanmaz. Yerelde bulunmayan `/wp-content/uploads/...` istekleri
  `.htaccess` kuralıyla `https://liderkirtasiye.com.tr/...` adresine yönlendirilir.
- Yerel sitede e-posta gönderimi kapalıdır (MailHog'a yönlenir); ödeme yalnız "Havale" açık.

## 9. Güvenlik

- Her çıktı bağlamına göre kaçışlıdır. JS tarafında kullanıcı/ürün verisi `innerHTML` ile değil
  `textContent` / DOM API ile basılır. Sunucudan gelen HTML parçaları yalnız kendi kaçışlı
  şablonlarımızdandır.
- Yönetim kayıtları ve REST yazma uçları yetki kontrolü (`edit_theme_options`, favori için
  giriş) ve nonce ister. Okuma uçları yalnız yayınlanmış ve görünür ürünleri döner.
- Bağlantı alanlarında yalnız http(s) ve göreli adresler kabul edilir; `javascript:` reddedilir.
- `html` bileşeni yalnız `unfiltered_html` yetkisiyle kaydedilir; diğer zengin metinler
  `wp_kses_post` ile temizlenir.
- İletişim formu: nonce, bal küpü alanı, IP başına hız sınırı (transient), başlık enjeksiyonuna
  karşı temizlenmiş alanlar.
- Önbellek dosyaları yalnız hash adlı CSS/JS/JSON'dur; kullanıcı girdisinden dosya adı
  üretilmez.

## 10. Performans bütçesi (kabul ölçütleri)

| Ölçüt | Hedef |
| --- | --- |
| Önbelleksiz HTML üretimi (ana sayfa, kategori, ürün) | ≤ 0,5 sn (sunucuda; yerelde Woodmart'a göre ≥ %70 daha hızlı) |
| Önbellekli TTFB (sunucu) | ≤ 0,1 sn |
| Kendi CSS'imiz (sayfa paketi, sıkıştırılmamış) | ≤ 60 KB |
| Kendi JS'imiz (sayfa paketi, sıkıştırılmamış) | ≤ 35 KB |
| Tema kaynaklı istek sayısı (görseller hariç) | ≤ 6 (CSS, JS, font, sprite, …) |
| DOM öğesi (kategori sayfası, 24 ürün) | ≤ 1.800 |
| LCP (masaüstü, önbellekli) | < 1 sn |
| Lighthouse mobil performans (üçüncü taraf etiketler hariç) | ≥ 90 |

Üçüncü taraf etiketleri (GTM, Clarity, Google Ads) bizim kontrolümüzde değildir; ayrıca raporlanır.
Sunucu ölçümleri Parça 4'teki test sitesinde yapılır.

## 11. Test stratejisi

- **PHPUnit (saf fonksiyonlar, WordPress'siz):**
  - alan şeması temizleyici (her tip, kötü girdiler)
  - düzen doğrulayıcı
  - ızgara sınıf üretimi
  - paket anahtarı
  - menü ağacı → JSON
  - `product_source` → sorgu argümanları
  - alternatif ürün geri düşme sırası
- **Uçtan uca (Playwright, yerel Docker):**
  - tüm sayfa türleri 200 dönmeli, HTML'de PHP uyarısı/hatası olmamalı
  - kategori filtreleme (AJAX + adres)
  - sepete ekle → çekmece → sepet → ödeme sayfasına ulaşma
  - favori ve karşılaştırma
  - mobil alt çubuk ve menü
  - hızlı görünüm
- **Performans betiği** (`dev/perf.sh` + Playwright): 5 URL için önbelleksiz TTFB ortalaması
  (10 tekrar), Woodmart ve Pivomart aynı veride. Ayrıca istek sayısı, bayt ve DOM ölçülür;
  bütçe aşılırsa başarısız olur.
- **Görsel kontrol:** masaüstü ve mobil ekran görüntüleri kullanıcıya gönderilir.

## 12. Bu parçanın dışında kalanlar / açık konular

- Sürükle-bırak düzenleyici (Parça 2), demo galerisi ve diğer demolar (Parça 3).
- Woodmart widget'lı sayfaların taşınması: İletişim, yasal sayfalar, kampanya sayfaları, Footer v2,
  Sipariş Tamamlandı bloğu, ana sayfa. Woodmart favori tablolarından taşıma ve canlıya alma
  Parça 4'tedir. Parça 1, bu sayfaların ihtiyaç duyduğu bileşenleri sağlar.
- **Google ile giriş:** Woodmart'ın sosyal giriş özelliği Lider'de yapılandırılmış görünüyor.
  Gerçekten kullanılıp kullanılmadığı Parça 4'te kontrol edilecek; kullanılıyorsa güvenilir bir
  eklentiyle (ya da ayrı bir güvenli uygulamayla) karşılanır. Tema içinde OAuth yazılmaz.
- Çerez onayı / Consent Mode entegrasyonu kapsam dışı; yalnız bilgi şeridi var.

## 13. "lider" ön ayarı (başlangıç görünümü)

Woodmart'taki mevcut kimlikten türetilir, Unimart tarzıyla yenilenir:
- **Renkler:** birincil kırmızı `rgb(223,53,46)`, ikincil lacivert `rgb(44,66,139)`, metin
  `#242424`, ikincil metin `#767676`.
- **Font ve ölçüler:** Inter; köşe yuvarlaklığı 10px; kapsayıcı 1600px.
- **Logo:** `uploads/2026/08/lider-kirtasiye-logo.png`.
- **Yapısal seçimler:**
  - header `search-center`
  - kart `bordered`
  - kategori sayfası `sidebar-left`, sayfa başına 24, "Daha fazla yükle"
  - ürün galerisi `thumbs-bottom`
  - favoriler açık, karşılaştırma kapalı
  - mobil alt çubuk açık
  - ücretsiz kargo çubuğu sepette ve mini sepette
- **Ana sayfa düzeni:**
  - `hero-slider` + iki `banner` (8/4 ızgara)
  - `marquee`
  - `category-showcase`
  - `product-showcase` ×4 (mevcut ana sayfadaki dört vitrinin karşılığı)
  - `brand-strip`
  - `trust-boxes`
