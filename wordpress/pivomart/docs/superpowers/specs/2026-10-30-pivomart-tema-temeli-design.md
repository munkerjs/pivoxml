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
- `product-body`: ürün detay sayfası. Satış odaklı tasarımı ve kanca haritası **Bölüm 5A**'da.
- `cart-drawer`: sağdan açılan sepet (offcanvas). Neden kullanıldığı ve içeriği **5D**'de.
  Veri kaynağı: hafif `?wc-ajax=pm_mini_cart` JSON ucu; istemcide `textContent` ile güvenli
  şekilde basılır.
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

## 5A. Ürün detay sayfası — satışı artıran tasarım

### 5A.1 İlkeler

1. **Karar için gereken her şey ilk ekranda.** Ne olduğu (başlık, marka, görsel), ne kadar
   tuttuğu (fiyat, indirim, taksit/havale), ne zaman geleceği (teslimat), güvenip
   güvenemeyeceği (puan, iade, güvenli ödeme) ve nasıl alınacağı (adet + Sepete Ekle / Hemen Al)
   kaydırmadan görülür.
2. **Yalnız gerçek veri.** Sahte aciliyet ve sahte sosyal kanıt yok:
   - "Son 3 ürün" yalnız gerçek stok ≤ eşik olduğunda gösterilir.
   - "Son 30 günde N adet satıldı" gerçek sipariş verisinden gelir ve eşiğin altındaysa gizlenir.
   - Geri sayım yalnız gerçek indirim bitiş tarihine göre çalışır.

   Bu yaklaşım hem güven verir hem de mevzuata (yanıltıcı ticari uygulama yasağı) uyar.
3. **Satışı kaybetme anlarını kurtar.**
   - Ürün tükendiyse "Gelince haber ver" ve alternatifler, butonun hemen yanında gösterilir.
   - Varyasyon seçilmediyse açık bir uyarı çıkar.
   - Sepete ekledikten sonra çekmecede "bununla birlikte alınanlar" önerilir.
4. **Mobil öncelikli.** Galeri parmakla kaydırılır, aşağı kayınca sabit alt çubukta fiyat ve
   "Sepete Ekle" görünür, bilgiler akordeonla açılır.
5. **Hız.** Ağır hesaplar (alternatif geri düşmesi, 30 günlük satış, 30 günlük en düşük fiyat,
   ilgili ürünler) ürün başına nesne önbelleğinde tutulur. Ürün kaydında temizlenir. Son
   gezilenler istemci tarafındadır. Yorumlar ekranın altında kalır.

### 5A.2 Sayfa düzeni (masaüstü, yukarıdan aşağı)

1. **Ekmek kırıntısı** ve kategoriye geri dön bağlantısı.
2. **Sol: galeri** (`thumbs-bottom` varsayılan; `thumbs-left`, `grid` varyantları)
   - indirim / yeni / tükendi rozetleri görselin üstünde
   - masaüstünde üzerine gelince yakınlaştırma; tıklayınca tam ekran görüntüleyici
   - video ve görsel karışık galeri; varyasyon seçilince ilgili görsele geçer
   - ilk görsel LCP için öncelikli yüklenir
3. **Sağ: özet** (sıra ve kancalar 5A.4'te). Masaüstünde galeri kayarken özet sütunu yapışkan
   kalır.
4. **Sıkça birlikte alınanlar.** Kaynak: Çapraz satışlar. Bu ürün + seçilenler onay kutularıyla
   gösterilir; toplam fiyat anında güncellenir, "Seçilenleri sepete ekle" tek istekte ekler.
   Liste boşsa bölüm hiç görünmez.
5. **Bu ürünün alternatifleri.** Unimart'taki satır görünümü: görsel, kategori, başlık, puan,
   fiyat, tek tıkla "Ekle".
   - **Kaynak sırası:** Yukarı satışlar → aynı marka **ve** aynı alt kategoriden stokta olanlar
     → aynı alt kategoriden stokta olanlar. En fazla 6 ürün; bu ürün ve tükenenler hariç.
   - **Ürün tükendiyse** bu bölüm özetin içine, butonun hemen altına taşınır: "Bu ürün tükendi —
     benzerleri hemen gönderilebilir".
6. **Ürün bilgileri.** Masaüstünde sekmeler, mobilde akordeon. WooCommerce'in
   `woocommerce_product_tabs` filtresi korunur, yani eklentilerin eklediği sekmeler de görünür.
   - **Açıklama:** uzun metin "Devamını oku" ile katlanır.
   - **Ürün özellikleri:** marka, SKU/GTIN, kategori, öznitelikler, ağırlık/ölçü; temiz bir
     tablo.
   - **Uyumlu modeller:** yalnız veri varsa görünür (bkz. 5A.3).
   - **Teslimat ve iade:** metni ayarlardan gelir, tüm ürünlerde ortaktır.
   - **Yorumlar:** puan özeti (5 → 1 yıldız çubukları), "Doğrulanmış alıcı" rozeti
     (WooCommerce'in kendi bilgisi), yorum formu.
7. **Benzer ürünler.** `wc_get_related_products()` ile kaydırmalı kartlar; filtreler korunur.
8. **Son gezdiğin ürünler.** localStorage + REST, sunucu yükü yok.
9. **Yapışkan satın alma çubuğu.**
   - **Masaüstü:** ana buton ekrandan çıkınca üstte görünür (küçük görsel, ad, fiyat, Sepete
     Ekle).
   - **Mobil:** altta görünür (fiyat + Sepete Ekle).
   - **İkinci bir form değildir.** Asıl formu tetikleyen bir vekildir; böylece eklenti alanları,
     varyasyon seçimi ve izleme betikleri tek ve doğru formda kalır. Varyasyon seçilmemişse
     sayfayı forma kaydırır ve uyarır.

### 5A.3 Özet alanındaki satış artırıcılar (hepsi ayarlardan açılıp kapanır)

- **Marka satırı:** marka logosu/adı (markanın tüm ürünlerine bağlantı), SKU, puan + yorum
  sayısı (yorumlara kaydırır).
- **Fiyat kutusu:**
  - Eski fiyat, yeni fiyat, **indirim %** ve **"₺X kazancınız"**; "KDV dahil" ibaresi.
  - **Son 30 günün en düşük fiyatı:** İndirimli üründe indirim öncesi fiyat olarak son 30 günün
    en düşük fiyatını göstermek için tema hafif bir fiyat geçmişi tutar. Tablo
    `{prefix}pm_price_history`; kayıt yalnız fiyat değiştiğinde yazılır (ürün kaydı kancası).
    Bu bilgi indirimi daha inandırıcı kılar ve Türkiye'deki indirim duyurusu kuralıyla uyumlu
    gösterim sağlar. Hukuki teyit kullanıcıdadır.
  - **İndirim bitiş geri sayımı:** yalnız gerçek `date_on_sale_to` varsa.
- **Ödeme bilgisi:** "Havale/EFT ile öde", taksit bilgisi.
  - Yalnız ayarlarda girilen gerçek oranlarla gösterilir; Tosla eklentisi taksit bilgisi
    sağlıyorsa ondan okunur.
  - Veri yoksa gösterilmez; uydurma taksit yok.
- **Kampanya kutusu:** ayarlardan gelen metin + isteğe bağlı kupon kodu ("Kopyala" düğmesi).
  Kupon WooCommerce'te gerçekten geçerliyse gösterilir.
- **Sosyal kanıt:** "Son 30 günde N adet satıldı".
  - Kaynak: `wc_order_product_lookup`, ürün başına 6 saat önbellek.
  - Eşiğin (varsayılan 5) altındaysa gizlenir.
- **Teslimat:**
  - PivoXML'in tahmini teslimatı (öncelik 25) olduğu gibi kullanılır.
  - Ayarlarda kesim saati girilirse "Saat 15:00'e kadar verilen siparişler bugün kargoda — 2 sa
    14 dk kaldı" sayacı eklenir; yalnız iş günü ve stokta olan üründe gösterilir.
  - PivoXML'in ücretsiz kargo rozeti (öncelik 11) korunur.
- **Stok:** "Stokta" / "Son N ürün" (gerçek stok ≤ eşik) / "Tükendi"; isteğe bağlı stok çubuğu.
- **Uyumlu modeller (Lider için güçlü):** kartuş/toner için "Hangi yazıcıya uyar?" sorusunu
  yanıtlar.
  - Yazıcı modelleri, aramaya bağlanan etiketler olarak gösterilir; ürün düzenleme ekranındaki
    "Uyumlu modeller" kutusundan (her satır bir model) ya da seçilen bir öznitelikten gelir.
  - Veri yoksa görünmez.
  - Pivosearch'ün ürün araması bu alanı zaten indeksliyorsa ek iş gerekmez; gerekirse sonradan
    bağlanır.
- **Varyasyon seçimi:**
  - Renk/görsel öznitelikleri için kutucuklar; diğerleri için düğme grubu. Açılır listeler
    gizlenir ama WooCommerce'in varyasyon formu aynen çalışır.
  - Tükenen seçenek üstü çizili görünür; seçince fiyat, stok ve görsel güncellenir.
- **Adet:** artır/azalt kutusu. PivoXML'in minimum adet ve adım değerlerine uyar (`woocommerce_quantity_input_args`).
- **Butonlar:**
  - **Sepete Ekle:** sayfa yenilenmeden; sonra sağ çekmece açılır ve "Bununla birlikte
    alınanlar" önerilir.
  - **Hemen Al:** sepete ekleyip doğrudan ödeme sayfasına götürür.
- **Toplu alım / teklif:** "Kurumsal veya toplu alım için teklif al" bağlantısı. WhatsApp veya
  iletişim sayfası; PivoXML WhatsApp kartı varsa o kullanılır, tekrar basılmaz.
- **Eylemler:** favori, karşılaştır, paylaş (bağlantıyı kopyala, WhatsApp).
- **Güven kutuları:** güvenli ödeme, iade süresi, faturalı ürün, kargo. Sayılar ve süreler
  **mağaza bilgilerinden** gelir (5C). "Orijinal ürün" ifadesi varsayılan olarak yoktur, çünkü
  Lider muadil ürün de satıyor (7A). Altında ödeme logoları.
- **Tükendi kurtarma:**
  - "Gelince haber ver" formu: e-posta + KVKK açık rıza kutusu; nonce ve hız sınırı var.
  - Kayıtlar `{prefix}pm_stock_alerts` tablosunda tutulur. Ürün stoğa girince
    (`woocommerce_product_set_stock_status` → instock) kuyruğa alınır ve WP-Cron ile e-posta
    gönderilir. Gönderilen kayıtlar silinir; 180 günden eski kayıtlar otomatik temizlenir.
  - Alternatifler butonun altına taşınır.

### 5A.4 Teknik kanca haritası (WooCommerce hook'ları — tek ürün sayfası)

> Not: Bu bölüm ve 6A, eklentilerin bağlandığı **teknik** WordPress/WooCommerce kancalarıdır.
> Kullanıcının kastettiği **pazarlama kancaları** (satın almaya iten tetikleyiciler) 5A.3, 5B
> ve 5D'dedir.

Kanca sözleşmesi (bkz. 6A) gereği şablon, WooCommerce'in **tüm** standart kancalarını varsayılan
sırasıyla çağırır. Kendi parçalarımız bu kancalara aşağıdaki önceliklerle eklenir. Bir eklenti
hangi kancaya yazarsa ürün sayfasında beklenen yerde görünür.

| Kanca | Öncelik | Ne basılır | Kaynak |
| --- | --- | --- | --- |
| `woocommerce_before_main_content` | 20 | ekmek kırıntısı (SEOPress varsa onun) | Woo / tema |
| `woocommerce_before_single_product` | 10 | bildirimler | Woo |
| `woocommerce_before_single_product_summary` | 10 | (Woo indirim rozeti kaldırılır, rozet galeride) | — |
| `woocommerce_before_single_product_summary` | 20 | **galeri** (Woo'nun galerisi yerine, aynı öncelikte) | tema |
| `woocommerce_single_product_summary` | 5 | başlık | Woo |
| | 7 | marka satırı (marka, SKU) | tema |
| | 10 | puan, fiyat | Woo (fiyat HTML filtresi korunur; PivoXML "fiyat sor" çalışır) |
| | 11 | ücretsiz kargo rozeti | PivoXML |
| | 12 | fiyat ekleri: kazanç, 30 gün en düşük, KDV dahil, geri sayım | tema |
| | 14 | ödeme bilgisi, kampanya kutusu | tema |
| | 16 | sosyal kanıt | tema |
| | 20 | kısa açıklama | Woo |
| | 22 | uyumlu modeller (kısa liste) | tema |
| | 25 | tahmini teslimat | PivoXML |
| | 26 | kesim saati sayacı (PivoXML teslimatı yoksa veya ayar açıksa) | tema |
| | 28 | stok durumu / stok çubuğu | tema |
| | 30 | **sepete ekle formu** (içinde `before_add_to_cart_form`, `before_add_to_cart_button` ← PivoXML paket/kademeli fiyat, adet, buton, `after_add_to_cart_button` ← GTM4WP ve SEOPress izleme, `after_add_to_cart_form` ← LiteSpeed) | Woo |
| `woocommerce_after_add_to_cart_button` | 5 | **Hemen Al** butonu | tema |
| `woocommerce_single_product_summary` | 31 | tükendi kurtarma: haber ver + alternatifler (yalnız tükendiyse) | tema |
| | 32 | eylemler (favori, karşılaştır, paylaş) | tema |
| | 34 | toplu alım / teklif bağlantısı | tema |
| | 35 / 36 / 38 | AI'ya sor / yetkili satıcı / WhatsApp kartı | PivoXML |
| | 40 | ürün meta (SKU, kategori, etiket) — sade | Woo |
| | 45 | güven kutuları + ödeme logoları | tema |
| | 50 | paylaşım kancası (boş bırakılır; eklentiler kullanabilir) | Woo |
| `woocommerce_after_single_product_summary` | 6 | sıkça birlikte alınanlar | tema |
| | 8 | bu ürünün alternatifleri (stokta olan üründe) | tema |
| | 10 | ürün bilgileri (sekmeler/akordeon, `woocommerce_product_tabs`) | Woo + tema |
| | 15 | (Woo'nun yukarı satış bloğu kaldırılır, alternatiflere taşındı) | — |
| | 20 | benzer ürünler (Woo'nun yerine, aynı öncelikte, aynı filtrelerle) | tema |
| | 25 | son gezdiğin ürünler | tema |
| `woocommerce_after_single_product` | — | yapışkan satın alma çubuğu, varsayılan Woo kancası | tema |

- Her tema parçası ayarlardan kapatılabilir. Ayrıca kendi kancasıyla
  (`pm_product_part_<ad>` eylemi + `pm_product_part_<ad>_enabled` filtresi) değiştirilebilir ya
  da taşınabilir.
- Yorumlar `comments_template` ve WooCommerce'in `woocommerce_review_*` kancalarıyla basılır.
- Yapılandırılmış veri (schema) temadan basılmaz: PivoXML WooCommerce'in ürün şemasını kapatıp
  kendisininkini basıyor, SEOPress de kendi şemasını yönetiyor. Tema yalnız görünür veriyi
  doğru tutar.
- **Sayfa yenilenmeden sepete ekleme (tüm eklentilerle uyumlu):** Ürün formu olduğu gibi
  `FormData` ile `?wc-ajax=pm_add_to_cart` adresine gönderilir.
  - WooCommerce'in kendi form işleyicisi (`wp_loaded`) ürünü normal yoldan ekler. Böylece
    doğrulamalar, PivoXML min. adet ve paket kuralları, ürün ek alanları ve
    `woocommerce_add_to_cart` kancaları (Pivosearch raporu dahil) aynen çalışır.
  - Uç, WooCommerce bildirimlerini ve mini sepet verisini döner.
  - JS yoksa form normal şekilde gönderilir.

## 5B. Pazarlama kancaları — site geneli

Ürün sayfasındakilere (5A.3) ek olarak, ziyaretçiyi her adımda bir sonraki adıma iten
tetikleyiciler aşağıda. Hepsi ayarlardan açılıp kapanır, **yalnız gerçek veriyle** çalışır (7A)
ve kişisel olanlar istemci tarafında doldurulur, böylece önbellek bozulmaz.

| Yer | Kanca (tetikleyici) | Veri kaynağı |
| --- | --- | --- |
| Üst duyuru şeridi (tüm sayfalar) | "{eşik} ve üzeri siparişlerde kargo bedava"; sepette ürün varsa kişiselleşir: "Ücretsiz kargoya {kalan} kaldı" / "Kargonuz bedava!" | 5C + sepet |
| Header sepet ikonu | adet rozeti; ücretsiz kargo kazanıldıysa küçük kamyon işareti | sepet |
| Ürün kartı rozetleri | İndirim %, **Fiyatı düştü** (son 30 günde gerçekten düştüyse), **Çok satan** (kategorisinde gerçek ilk 10), Yeni (N gün), **Kargo bedava** (ürün fiyatı ≥ eşik ya da PivoXML ürün bazlı ücretsiz kargo), Son N ürün | fiyat geçmişi, satış verisi, 5C, stok |
| Ürün kartı | hızlı sepete ekle; paket/kademeli fiyat varsa "Adet fiyatı …'den başlayan" | PivoXML |
| Kategori sayfası | hızlı filtre çipleri (İndirimde, Çok satan, Kargo bedava, Stokta); kategori içi kampanya bannerı | 5C, sorgu |
| Ürün sayfası | 5A.3'teki tüm kancalar + "Bu ürünle ücretsiz kargoya {kalan} kaldı" / "Bu ürün kargo bedava" | 5C + sepet |
| Sepete ekleme anı | çekmece açılır: ücretsiz kargo çubuğu, "Bununla birlikte alınanlar" (çapraz satış → yoksa alternatif/ilgili), kupon ipucu | 5C, çapraz satış |
| Sepet sayfası | ücretsiz kargo çubuğu + "Ücretsiz kargo için şunları da ekleyebilirsin" (kalan tutara en yakın, stokta olan, fiyatı ≥ kalan tutar olan 4 ürün; sepetteki kategorilerden) | 5C, sorgu |
| Ödeme sayfası | ücretsiz kargo durumu, güven kutuları, iade/teslimat özeti (sürprizsiz) | 5C |
| Geri dönen ziyaretçi | "Sepetinde {n} ürün seni bekliyor" şeridi; ana sayfada "Son gezdiklerin" | çerez / localStorage |
| Favoriler | favorideki ürünün fiyatı düştüyse favoriler sayfasında ve ikon rozetinde "Fiyatı düştü" | fiyat geçmişi |
| 404 / boş arama | çok satanlar + popüler kategoriler (ölü sayfayı satışa çevirir) | satış verisi |

## 5C. Tek doğruluk kaynağı: mağaza bilgileri ("facts")

**Kural:** Kargo ücreti, ücretsiz kargo eşiği, kargo firması, kesim saati, hazırlık süresi, iade
süresi gibi sayılar **hiçbir metne elle yazılmaz.** Hepsi tek bir merkezden okunur. WooCommerce'te
kargo fiyatı ya da eşik değişince sitedeki her metin, çubuk, rozet ve sayfa kendiliğinden
güncellenir.

- `pm_facts()` tek fonksiyondur. Değerleri **canlı kaynaktan** okur:
  - **Ücretsiz kargo eşiği:** WooCommerce kargo bölgesindeki "Ücretsiz Kargo" yönteminin
    `min_amount` değeri (Lider: Tüm Türkiye → 2.500 ₺). Birden fazla bölge varsa varsayılan
    bölge (ayarlardan seçilir) esas alınır. "İndirimler sonrası" ayarı da okunur ve çubuk
    WooCommerce'in kendi hesabıyla birebir aynı tutarı kullanır.
  - **Kargo ücreti ve firması:** aynı bölgedeki sabit ücret (flat rate) yönteminin ücreti ve
    başlığı (Lider: Hepsijet Kargo, 115 ₺). Sınıf bazlı ücretler varsa "… başlayan" ifadesi
    kullanılır.
  - **Ürün bazlı ücretsiz kargo:** PivoXML'in `_vst_free_shipping` işareti. Sepette böyle bir
    ürün varsa çubuk "kazanıldı" gösterir; tema PivoXML'in mevcut
    `vt_cart_free_shipping_unlocked` filtresini de uygular, eklentiye dokunmadan uyumlu olur.
  - **Tema ayarlarındaki bilgiler:** kesim saati, hazırlık süresi (iş günü), iade süresi (gün),
    iade kargosunu kimin ödediği, işletme kimliği (ünvan, adres, telefon, e-posta, MERSİS/vergi
    no). İşletme kimliği PivoXML sözleşme şablonlarındaki bilgilerle aynı olmalıdır; Parça 4'te
    eşleştirilir.
- **Metinlerde yer tutucu:** Duyuru şeridi, güven kutuları, banner metinleri, ürün sayfası
  "Teslimat ve iade" sekmesi gibi tüm tema metinleri `{ucretsiz_kargo_esigi}`, `{kargo_ucreti}`,
  `{kargo_firmasi}`, `{kalan_tutar}`, `{kesim_saati}`, `{iade_suresi}` gibi yer tutucularla
  yazılır. Görüntülenirken `wc_price()` ile para birimi biçiminde doldurulur.
- **Sayfa ve yazılarda kısa kod:** `[pm_bilgi anahtar="ucretsiz_kargo_esigi"]`. Teslimat ve
  Kargo, Yardım, İade sayfaları gibi düz metinlerde de aynı değer kullanılır. Parça 4'te bu
  sayfalardaki elle yazılmış rakamlar kısa kodla değiştirilir.
- **Önbellek tutarlılığı:** Aşağıdaki değişikliklerde `settings` içerik sürümü artar
  (parça önbelleği yenilenir) ve LiteSpeed'e "tümünü temizle" sinyali gönderilir:
  - kargo bölgesi/yöntemi değişikliği (`woocommerce_shipping_zone_method_*`, ilgili seçenek
    güncellemeleri)
  - vergi ayarı değişikliği
  - tema "mağaza bilgileri" kaydı

  Böylece eski eşik hiçbir sayfada önbellekten görünmez.
- Değer bulunamazsa (ör. ücretsiz kargo yöntemi kapalı) o değeri kullanan metin ve çubuk **hiç
  gösterilmez.** Yanlış rakam göstermek yerine susmak tercih edilir.

## 5D. Offcanvas (sağdan açılan) sepet — karar: **evet**

Gerekçe: Kırtasiye ve sarf malzemesinde sepet genelde çok kalemli. Ziyaretçiyi sepet sayfasına
atmak alışverişi böler; sadece "Sepete eklendi" bildirimi ise sepeti büyütme fırsatını kaçırır.
Çekmece, sayfadan çıkmadan sepeti büyütmenin en güçlü yeri ve Lider'de zaten alışılmış bir
davranış.

- **Ne zaman açılır:** sepete eklenince ve header sepet ikonuna tıklanınca. Ayarlardan "yalnız
  bildirim göster" seçeneğine çevrilebilir.
- **İçerik (yukarıdan aşağı):**
  - **Ücretsiz kargo çubuğu:** "{kalan_tutar} daha ekle, kargo bedava" → "Kargonuz bedava!"
    (5C).
  - **Ürünler:** görsel, ad, varyasyon, adet artır/azalt (PivoXML min. adet/adım kuralına uyar),
    sil (geri al bağlantısıyla).
  - **Öneri şeridi:** "Bununla birlikte alınanlar" (son eklenen ürünün çapraz satışları → yoksa
    alternatifleri); ücretsiz kargoya az kaldıysa tutarı tamamlayacak ürünler öne alınır.
  - **Kupon:** "Kuponun var mı?" (katlanır).
  - **Toplam:** ara toplam ve kargo bilgisi ("Kargo: {kargo_ucreti}" / "Bedava"). Kargo
    sürprizi olmaz (7A).
  - **Butonlar:** "Sepete git" ve "Ödemeye geç".
- **Erişilebilirlik ve hız:** odak tuzağı, Esc ile kapanma, `aria` etiketleri. Kapalıyken hiçbir
  istek atmaz; WooCommerce'in ağır `cart-fragments` betiği kullanılmaz.

## 6A. Kanca sözleşmesi (teknik WooCommerce hook'ları — tüm sayfalar)

- Tema, WooCommerce şablonlarındaki standart kancaların **hiçbirini atlamaz**: tek ürün, döngü
  (`woocommerce_before_shop_loop_item` … `woocommerce_after_shop_loop_item_title` …
  `woocommerce_after_shop_loop_item`), arşiv (`woocommerce_before_shop_loop`,
  `woocommerce_after_shop_loop`, `woocommerce_archive_description`), sepet, ödeme, hesap ve
  e-posta kancaları.
- Bir WooCommerce varsayılan parçası yalnız **eşdeğeri aynı kancaya ve aynı önceliğe**
  konarak kaldırılır. Kaldırılan her parça `inc/woo/hooks.php` içinde tek yerde, gerekçesiyle
  listelenir.
- Kendi ürün listelerimiz (alternatifler, birlikte alınanlar, vitrinler, son gezilenler) her
  ürün için döngü kancalarını çağırır ve `wc_set_loop_prop( 'name', '<liste-adı>' )` ayarlar.
  Böylece GTM4WP ve SEOPress liste izlemesi her listede çalışır.
- `body_class`, `post_class`, `wp_body_open`, `wp_head`, `wp_footer` her şablonda çağrılır
  (GTM noscript, Pivosearch, Tosla ve LiteSpeed bunlara bağlı).
- Tema yeni kancalar da sunar (`pm_before_header`, `pm_after_header`, `pm_before_footer`,
  `pm_product_part_*`, `pm_card_*`, `pm_archive_*`). Belgesi `docs/hooks.md`'dedir.
- Uçtan uca testte bir "kanca denetimi" eklentisi (yalnız yerelde) her kancaya işaret basar.
  Test, tüm işaretlerin sayfada beklenen sırada bulunduğunu doğrular.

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

## 7A. Google Merchant uyumu ("Yanlış beyan" politikası ve ilgili kurallar)

Kaynak: Google Alışveriş reklamları politikaları → Yanlış beyan
(support.google.com/merchants/answer/6150127). Velocity/PivoXML'deki mevcut "Yanlış Beyan"
kuralları (muadil ürün, gerçek işletme kimliği, uydurma vaat yok) tema için de aynen geçerlidir.
İhlal; ürün reddi veya Merchant hesabının askıya alınması demektir. Tema şunları **tasarım
gereği** sağlar:

- **İşletme kimliği ve iletişim:**
  - Footer'da ve İletişim sayfasında gerçek ticari ünvan, açık adres, telefon ve e-posta (5C)
    bulunur. Header'da telefon/iletişim bağlantısı yer alır.
  - Bilgiler eksikse yönetim panelinde uyarı çıkar; tema bunları uydurmaz ve örnek değer
    göstermez.
- **Fiyat şeffaflığı:**
  - Gösterilen fiyat, WooCommerce'in KDV dahil fiyatıdır ve ürün sayfasında "KDV dahil" yazar.
    Tema fiyatı **değiştirmez veya yuvarlamaz**. Böylece sayfa fiyatı, feed'deki ve şemadaki
    fiyatla birebir aynıdır.
  - Üstü çizili eski fiyat yalnız WooCommerce'te indirim gerçekten aktifken görünür. İndirim
    öncesi fiyat referansı olarak son 30 günün en düşük fiyatı kullanılır (5A.3).
  - Kargo ücreti ve ücretsiz kargo koşulu ürün sayfasında, çekmecede ve sepette ödemeden önce
    görünür (5C). Gizli ücret yoktur.
- **Stok doğruluğu:** "Stokta" yalnız WooCommerce stok durumu stoktaysa yazar. Tükenen ürün açıkça
  "Tükendi" olarak gösterilir ve sepete eklenemez. Ön siparişli (backorder) ürün "Ön sipariş —
  tedarik süresi …" olarak gösterilir, stokta gibi sunulmaz.
- **Teslimat ve iade görünürlüğü:**
  - Hazırlık ve teslimat süresi fiyatın yakınında, ana metinde gösterilir (dipnotta değil).
  - İade süresi ve iade kargosunu kimin ödediği ürün sayfasındaki "Teslimat ve iade"
    bölümünde, footer'da ve İade Koşulları sayfasında aynıdır (5C kaynağı).
- **Muadil (uyumlu) ürünler:**
  - Ürün sayfasındaki marka satırı PivoXML'in yazdığı üretici markasını (`_vst_brand`), yoksa
    WooCommerce marka terimini gösterir.
  - Muadil üründe (PivoXML `VST_Merchant_Policy::is_compatible` ya da aynı mantığın PHP eşi)
    OEM markası (HP, Canon…) **marka olarak ve logo olarak gösterilmez**. "Uyumlu modeller"
    alanı "… ile uyumludur" şeklinde sunulur.
  - Tema hiçbir yerde varsayılan olarak "orijinal" rozeti veya ifadesi kullanmaz.
- **Uydurma vaat ve sosyal kanıt yok:**
  - Varsayılan metinlerde "aynı gün kargo", "7/24", "en ucuz", "koşulsuz iade", "%100 orijinal"
    gibi ifadeler yoktur. Teslimat ve iade vaatleri yalnız mağaza bilgilerinden gelir.
  - Puan ve yorumlar yalnız gerçek WooCommerce yorumlarıdır; yorum yoksa yıldız gösterilmez.
  - Satış sayısı, stok uyarısı ve geri sayım yalnız gerçek veriden gelir (5A.1).
- **Görseller:** Rozetler ürün görselinin **üstüne CSS katmanı olarak** basılır; görsel dosyası
  değiştirilmez. Paylaşım ve şema görselleri temiz orijinal görseldir.
- **Açılış sayfası kalitesi:**
  - Ürün sayfası, içeriği kapatan açılır pencere göstermez; çerez bildirimi içeriği örtmeyen
    alt şerittir.
  - Sayfa hızlı açılır ve mobil uyumludur.
  - Ödeme adımlarında toplam tutar, kargo ve sözleşmeler (PivoXML) ödemeden önce görünür.
- **Yapılandırılmış veri tutarlılığı:** Şemayı PivoXML/SEOPress basar; tema görünür fiyat, para
  birimi, stok ve markanın şemayla aynı veriden gelmesini sağlar. Uçtan uca test ürün sayfasında
  görünür fiyat = JSON-LD fiyatı ve görünür stok = JSON-LD `availability` kontrolü yapar.
- **Kontrol listesi:** Her yeni bileşen için Merchant kontrol listesi `docs/merchant-checklist.md`
  belgesinde tutulur ve kod incelemesinde kontrol edilir.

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
- Tema tabloları (`pm_price_history`, `pm_stock_alerts`) `dbDelta` ile oluşturulur ve yalnız
  `$wpdb->prepare` ile sorgulanır. "Haber ver" kayıtları kişisel veridir:
  - açık rıza metni ve rıza zamanı saklanır
  - e-postada "aboneliği iptal et" bağlantısı (imzalı belirteç) bulunur
  - gönderimden sonra veya 180 günde silinir
  - yerel geliştirme ortamına asla taşınmaz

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
  - 30 günlük en düşük fiyat hesabı (fiyat geçmişinden)
  - kesim saati sayacı (iş günü, saat dilimi `Europe/Istanbul`)
  - sosyal kanıt eşiği
  - yer tutucu doldurma (`{ucretsiz_kargo_esigi}` vb.); eksik değerde metnin gizlenmesi
  - ücretsiz kargo kalan tutar hesabı (indirim öncesi/sonrası ayarı, ürün bazlı ücretsiz kargo)
  - muadil ürün → OEM markası gösterilmez kuralı
- **Uçtan uca (Playwright, yerel Docker):**
  - tüm sayfa türleri 200 dönmeli, HTML'de PHP uyarısı/hatası olmamalı
  - kategori filtreleme (AJAX + adres)
  - sepete ekle → çekmece → sepet → ödeme sayfasına ulaşma
  - favori ve karşılaştırma
  - mobil alt çubuk ve menü
  - hızlı görünüm
  - ürün sayfası: varyasyon seçimi, Hemen Al, birlikte alınanları toplu ekleme, yapışkan çubuk,
    tükendi → haber ver
  - kanca denetimi (6A): ürün, kategori, sepet, ödeme sayfalarında tüm standart kanca işaretleri
    beklenen sırada
  - **mağaza bilgisi yayılımı (5C):** WP-CLI ile ücretsiz kargo eşiği ve kargo ücreti
    değiştirilir. Ardından duyuru şeridi, ürün sayfası, çekmece, sepet, güven kutuları ve
    `[pm_bilgi]` kullanan sayfa yeni değeri gösterir; eski değer hiçbir yerde kalmaz.
  - Merchant tutarlılığı (7A): görünür fiyat ve stok = JSON-LD; tükenen ürün sepete eklenemez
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
