# Pivomart — Geliştirici rehberi

Bu belge, Pivomart temasını geliştirmeye devam edecek kişi ya da ajan içindir (ör. PivoXML ajanı, yeni bir Claude
oturumu). Depoyu ilk açan birinin mimariyi, komutları, kuralları, canlıya alma yolunu ve tuzakları tek yerden
öğrenmesi amaçlanır. PivoXML ile veri alışverişinin ayrıntısı ayrı belgede: **`docs/pivoxml-entegrasyon.md`**.

Durum: **0.2.23 + Pivomart Child 1.0.0** (01.11.2026, **teslim sürümü**). liderkirtasiye.com.tr'de canlı; etkin tema
alt tema `pivomart-child`. faksfotokopi.com'da (aynı şirket, paylaşımlı hosting) mağaza sahibi zip ile kurup günceller.
Bundan sonraki süreçleri **PivoXML ekibi** yönetir. Teslim paketi: `paket/teslim-0.2.23/` (bkz. §12).

---

## 1. Ne bu?

Pivomart, Lider Kırtasiye için sıfırdan yazılmış, **bileşen tabanlı WooCommerce teması**. Woodmart + Elementor'un
yerini aldı.

- **Hız:** sayfa başına tema 1 CSS + 1 JS. Önbelleksiz üretim ~0,1–0,25 sn; Woodmart'ta 2,8 sn idi.
- **Elementor'a bağımsız:** sayfalar "düzen" (JSON) + bileşenlerden kurulur.
- **Çok demolu:** aynı kod, farklı ön ayarlarla farklı görünen siteler.
- **Panelden yönetim:** Woodmart tarzı ayar paneli. Sitede görünen ~450 metin panelden değişir.
- **Yasal uyum:**
  - Google Merchant "yanlış beyan" kuralları: muadil üründe OEM marka gösterilmez, kanıtsız indirim yok.
  - Ticaret Bakanlığı 30 gün en düşük fiyat kuralı.
  - KVKK: açık rıza ve geri alınabilir izinler.
- **PivoXML (velocity-storefront) ile uyumlu:** eklenti verisi okunur, eklentinin koduna dokunulmaz.

Kullanıcı (mağaza sahibi) **teknik değil ve Türkçe** konuşur. Açıklamalar sade olsun. "Yapıldı" demeden önce
çalıştırıp doğrulayın.

## 2. Depo yapısı

```
~/Projects/pivomart/            (ayrı git deposu, yalnız yerel; uzak depo yok)
├── theme/pivomart/             ← TEMA (sitelere yüklenen klasör budur)
├── build.mjs, package.json     ← varlık derlemesi (esbuild), ikon sprite'ı, fontlar
├── tests/unit/                 ← bağımlılıksız PHP birim testleri (php tests/unit/run.php)
├── dev/                        ← Docker yerel site (:8090), yardımcı betikler
├── theme/pivomart-child/       ← ALT TEMA (Lider'de etkin olan; mağaza sahibinin kendi kodu için)
├── docs/                       ← bu rehber, PivoXML sözleşmesi, spec/plan belgeleri
└── paket/                      ← dağıtım çıktıları (zip, ayar dosyaları) — git'te değil
```

### Tema içi

```
theme/pivomart/
├── functions.php        PM_VERSION, PM_DIR, PM_URI → inc/bootstrap.php
├── style.css            Tema başlığı (Version: alanı PM_VERSION ile aynı tutulur)
├── header.php footer.php front-page.php page.php single.php search.php 404.php index.php
├── woocommerce.php      Woo şablon girişi (arşivler archive-body bileşeniyle)
├── woocommerce/         Woo şablon geçersiz kılmaları (az sayıda)
├── templates/           campaign(s).php, search-empty.php
├── components/<id>/     BİLEŞENLER (aşağıda)
├── inc/
│   ├── bootstrap.php    tüm dosyaların yüklenme sırası
│   ├── core/            saf/çekirdek sınıflar (Pivomart\ ad alanı) — çoğu birim testli
│   ├── woo/             WooCommerce özellikleri (her dosya bir konu)
│   ├── admin/           yönetim paneli (yalnız is_admin())
│   ├── compat/          PivoXML ve Woodmart alt teması uyumu
│   ├── texts/           panelden değiştirilebilen metinler (genel/site/urun/sepet)
│   └── *.php            setup, rest, cli, migrate, push, blog, demos, perf, texts
├── presets/             ön ayarlar: lider, demo-kirtasiye, demo-elektronik, demo-market, demo-moda
└── assets/
    ├── src/base.css base.js     temel stil + JS (bileşen başlatıcı, çekmeceler, sepet durumu)
    ├── dist/                    DERLENMİŞ çıktı (git'te; siteye bu gider) — elle düzenlemeyin
    ├── admin/                   panel.js/css, layout-editor.js/css (derlenmez, doğrudan)
    ├── icons.svg                Tabler ikon sprite'ı (build üretir)
    └── fonts/                   Inter (OFL)
```

### `inc/` dosya haritası

| Dosya | Görev |
|---|---|
| `core/Schema.php` | Alan şeması: bileşen props'ları ve ayarların **tek temizleme merkezi** (text, textarea, richtext, number, toggle, select, color, image, menu, term, icon, link, product (tek ürün), product_source, repeater, order). Bileşen alanında `"variants": [..]` = yalnız o görünümlerde (düzenleyicide Görünüm sekmesinde); tekrarlayıcıda `"row"` = satır adı (akordeon başlığı) |
| `core/Registry.php` | `components/<id>/component.json` manifestlerini okur ve doğrular |
| `core/Render.php` | Öğe → props temizliği → (önbellekli) `components/<id>/render.php`; `Render::variant()`, `Render::structural()` |
| `core/Layout.php` | Düzen modeli: bölüm (section) → öğe (item); 12 sütun (`span.lg/md/sm`); container boxed/wide/full; boşluk none/sm/md/lg |
| `core/Slots.php` | Düzen yuvaları: `pm_layout` yazı türü (post_content = JSON, meta `_pm_slot`). Yuvalar: `home`, `footer`, `archive_top`, `archive_bottom`, `product_bottom`, `page:<ID>`, `campaign:<ad>`. Revizyonlar açık |
| `core/Settings.php` + `core/defaults.php` | Ayarlar: varsayılanlar + `pm_settings` seçeneği; noktalı yol: `Settings::get( 'archive.columns', 4 )` |
| `core/Cache.php` | Sürüm grupları (`products`, `terms`, `menus`, `settings`) + parça önbelleği (`wp_cache`; canlıda Redis object cache var) |
| `core/Assets.php` | Sayfada kullanılacak bileşenler head'den önce bilinir → base + bileşen CSS/JS **tek paket** (`uploads/pivomart/cache/<hash>.css/js`) |
| `core/Facts.php` | Mağaza bilgileri **tek kaynak**: kargo eşiği/ücreti WooCommerce kargo bölgesinden canlı; ünvan/adres/telefon/MERSİS panelden (boşsa PivoXML satıcı bilgisinden). Metinde `{ucretsiz_kargo_esigi}`, `{telefon}`… yer tutucuları |
| `core/Tokens.php` | Tasarım belirteçleri → `:root` CSS değişkenleri (`--pm-primary` vb.) |
| `core/Menu.php` | Mega menü: ilk iki seviye sunucuda, derinler statik JSON dosyasından |
| `core/Pricing.php`, `woo/insights.php` | Fiyat geçmişi (`wp_pm_price_history`), 30 gün en düşük, "fiyatı düştü", 30 günlük satış |
| `core/Badges.php` | Rozetler — yalnız gerçek veriden |
| `core/Alternatives.php`, `core/Relations.php`, `woo/relations.php` | Alternatif ürünler; iki yönlü uyumlu ürünler (`_pm_related`, `wp_pm_relations`) |
| `core/CampaignRules.php`, `woo/campaigns.php`, `templates/campaign*.php` | Kampanya motoru (X al Y öde, eşik indirimi/hediye, gün/saat) + `/kampanyalar/` |
| `core/PopupRules.php`, `woo/popups.php` | Popup'lar (bülten, kupon…) |
| `core/Newsletter.php`, `woo/newsletter.php` | Bülten aboneliği (`wp_pm_subscribers`, İYS sütunlu CSV) |
| `core/WebPush.php`, `push.php` | PWA + kendi Web Push'umuz (RFC 8291; dış servis yok) |
| `core/ContentClean.php`, `migrate.php` | Elementor/Woodmart sayfalarını sade HTML'e taşıma (`wp pivomart migrate_pages`) |
| `core/Cutoff.php` | Kargo kesim saati sayacı (teslimat kutusu açıkken o üründe basılmaz) |
| `core/Maps.php` | İletişim haritası: adres / arama / koordinat / Google Haritalar bağlantısı → iframe adresi |
| `core/Qty.php` | Adet kuralları: en az adet stoğu aşarsa stok kadar (`cap_min`); PivoXML `_vst_min_qty` süzgeci `compat/pivoxml.php`'de |
| `woo/setup.php`, `woo/loop.php` | Woo kurulumu, ürün kartı verisi |
| `woo/single.php` | Ürün sayfası parçaları (fiyat notu, stok, Hemen Al, güven, kanca haritası) |
| `woo/filters.php` | Kategori filtreleri: önbellekli SQL facet sayıları, hızlı filtreler, kapsam (`pm_scope_ids`) |
| `woo/lists.php` | Ürün listeleri (panelden tanımlanır, rewrite): türler best, new, sale, **lowstock** (Son fırsatlar), bundle, freeship, campaign — ör. `/cok-satanlar/`, `/son-firsatlar/` |
| `woo/sources.php` | `product_source` → ürün kimlikleri (latest, best_selling, **most_viewed** — PivoXML istatistiği, on_sale, featured, category, brand, tag, ids, related, upsells, cross_sells) |
| `woo/cart.php`, `woo/store-api.php`, `woo/ajax.php` | Sepet çekmecesi, ücretsiz kargo çubuğu — WooCommerce **Store API** üzerinden |
| `woo/auth.php`, `woo/google-login.php` | Giriş/üye ol (çekmece + Hesabım), en az 6 karakter şifre, Google ile giriş (OAuth, kütüphanesiz) |
| `woo/bacs.php` | Havale/EFT: banka seçimi, havale bildirimleri |
| `woo/stock-alerts.php` | "Stoğa girince haber ver" (KVKK onaylı) |
| `woo/privacy.php` | Hesabım → Gizlilik ve izinler |
| `woo/tracking.php` | GA4 + Google Ads gelişmiş dönüşüm + İzin Modu v2 (GTM'siz) |
| `rest.php` | `pivomart/v1` okuma uçları: `/products?ids=` (son bakılanlar, favoriler), `/quick-view/<id>` (hızlı bakış); push uçları `push.php`'de |
| `cli.php` | `wp pivomart preset apply <ad>`, `demo`, `migrate_pages`, `relations rebuild`, `cache flush`, `slot get/set` |
| `admin/settings.php` | Ayar şeması `pm_admin_schema()` → form; temizleme `pm_admin_clean()` |
| `admin/panel.php` | Panel: gruplu menü, arama, AJAX kayıt, **Yedekle / taşı** (dışa/içe aktarma; başka siteye eşlemeli: `pm_panel_refs()`, `pm_panel_localize()`) |
| `admin/texts.php` | Pivomart → Metinler |
| `admin/demos.php`, `demos.php` | Demo Kurulum (ön ayar uygula / geri al) |
| `compat/pivoxml.php` | PivoXML uyumu (kanca öncelikleri, satıcı bilgisi, sözleşme sayfaları) |
| `compat/woodmart-child.php` | Eski alt tema kısa kodları: `[site_adi]`, `[site_url]`, `[tarih]`, `[magaza_detay]`, `[magaza_banka_hesaplari]` |
| `perf.php` | Engelleyici kaynakları erteleme (`pm_async_styles`), LCP görsel ön yüklemesi (`pm_lcp_preload_tags`), sayfa geçişi speculation rules (Pivomart → Hız) |

### 0.2.18 ile gelen dosyalar

| Dosya | Görev |
|---|---|
| `inc/core/HeaderBuilder.php` | Header oluşturucu veri modeli + doğrulama (birim testli, `tests/unit/HeaderBuilderTest.php`) |
| `inc/header-builder.php`, `inc/admin/header-builder.php`, `assets/admin/header-builder.{js,css}`, `components/header-builder/` | Çizim, panel ekranı (sürükle-bırak), kayıt ucu `pm_hb_save`, stil |
| `inc/woo/compare.php`, `compare.php`, `components/compare/` | Ürün karşılaştırma (çekmece, `/karsilastir/` tablo) |
| `inc/woo/shopmode.php` | Katalog modu, üye girişi olmadan fiyat yok |
| `inc/maintenance.php` | Bakım modu (503 sayfası, geri sayım) |
| `inc/custom-code.php` | Özel CSS/JS (cihaz başına, panel) — alan türü `code` (`Schema`) |
| `components/cookie-notice/` | Çerez yöneticisi (şerit/kutu, tercihler) — ayarlar `cookie` sekmesi |
| `inc/blog.php`, `index.php`, `single.php`, `components/blog/script.js` | Blog ayarları (`blog.*`), içindekiler, ilerleme çubuğu |

### 0.2.35 ile gelenler

| Dosya | Görev |
|---|---|
| `inc/core/CategoryShowcase.php` | Kategori vitrini: görsel önceliği (öğe görseli > kategori görseli > "görsel için ürün" > otomatik) + slider ayarları (testli) |
| `components/category-showcase/variants/slider.php`, `script.js`, `slider.js` | Slider varyantı; `slider.js` saf sayfa hesabı (`tests/js/category-slider.test.mjs`) |
| `assets/admin/layout-editor.{js,css}` | Geniş ayar paneli + "Paneli genişlet", tekrarlayıcı akordeonu (kapalı satırın alanları DOM'da yok; `rteFlush` önce state'e yazar), tek ürün seçici (`productOne`) |

### 0.2.32 ile gelenler

| Dosya | Görev |
|---|---|
| `inc/core/Delivery.php` + `components/product-body/delivery.js` | Teslimat kutusu hesabı (kargo günü, tahmini teslimat, tatil tablosu 2026-2030, etiketler). **İkisi aynı algoritma**: biri değişirse öteki de; ortak vakalar `tests/unit/fixtures/delivery-cases.json` (`npm test` PHP + `node tests/js/delivery.test.mjs`) |
| `inc/core/Provinces.php` | 81 il: bölge + merkez koordinatı, adresten il, `TRnn` → plaka, yol sınıfı, en yakın il |
| `inc/woo/delivery.php` | Kutunun çizimi, uygunluk (`pm_dbox_active`), sayfaya gömülen yapılandırma |
| `inc/core/SummaryOrder.php` + `inc/woo/single.php` `pm_summary_apply()` | Ürün özeti sırası (yuva modeli, `docs/pivoxml-entegrasyon.md` §3) |
| `Schema` alan türü `order` | Sıralı anahtar listesi (panel.js `order()`, PivoXML `PivomartCard` `OrderInput`) |

Derleme: JS girişleri artık esbuild ile **paketlenir** (`bundle: true`); bir bileşen betiği saf bir modülü `import` edebilir
(çıktı yine bileşen başına tek dosya). CSS eskisi gibi paketlenmez.

### 0.2.24 ile gelenler (PivoXML Mağaza Kurucu)

- `inc/package.php` — `pm_apply_package()` (tek pakette ayar/metin/düzen/menü/site kimliği/görsel; önce doğrulama), `pm_package_presets()`,
  `pm_package_components()`. Saf yardımcı `inc/core/Package.php` (başvuru çözümü `@cat:`/`@sku:`/`@img:`…, düşen öğe raporu) + test.
- `inc/seo.php` + `inc/core/Seo.php` — dahili SEO (başlık/açıklama/canonical/OG/Organization); harici SEO eklentisi varsa kapalı.
- `inc/maintenance.php` — `pm_preview_token_new()` / `pm_preview_ok()`: bakım modunu aşan süreli önizleme bağlantısı.

### 0.2.19–0.2.23 ile gelenler

| Dosya / ayar | Görev |
|---|---|
| `core/Qty.php` `pack_label()` | "10'lu / 12'li / 6'lı / 3'lü" (ünlü uyumu, birim testli) |
| `woo/loop.php` `pm_pack_mode()`, `pm_pack_qty()` | Paketli ürün modu `shop.pack` (off / unit / total; panel: Mağaza → Fiyat gösterimleri). Varyasyonlu ve "Çok Al Az Öde" ürün hariç |
| `woo/insights.php` `pm_price_markup()` + price_html süzgeci (18) | unit: "En az N adet · Sepete X eklenir" notu; total: paket toplamı. `pm_sales_30d` dışlama listesiyle sayar (0.2.23) |
| `compat/pivoxml.php` | `vst_merchant_payload`: yalnız `total` modunda fiyat × en az adet + başlık eki |
| `woo/loop.php` `pm_card_opt`, `pm_product_barcode`, `pm_card_excerpt/cat/stock`, `pm_card_buy_html()` | Kart göster/gizle (`card.*`), barkod sırası `_vst_gtin` → `global_unique_id` → `_barcode/_ean/_gtin` |
| `components/product-card/parts/card.php` + `variants/{centered,icons,slide,expand}.php` | Kart çizimi; 4 yeni tasarım (panel.js `SK['product-card']` önizlemeleri) |
| `woo/single.php` | Ürün sayfası göster/gizle (`product.show_*`, `product.act_*`) |
| `woo/ajax.php` + `components/cart-drawer/script.js` | Çekmece satırında `step` (paket adımı) |
| `woo/popularity.php` (yeni) | Sepette ilgi mesajları (`cart.pop`), tablo `{prefix}pm_pop`, REST `pivomart/v1/pop/wish` |
| `woo/campaigns.php` `pm_camp_seo()`, `templates/campaigns.php` | Kampanyalar sayfası ayarları `camp_page` (form üst/alt/gizli, SEO başlık/açıklama) |
| `theme/pivomart/screenshot.png`, `theme/pivomart-child/` | Görünüm → Temalar görseli; alt tema (ilk etkinleştirmede `theme_mods` + Ek CSS'i bir kez devralır, bayrak `pmc_mods_copied`) |

## 3. Bileşen sistemi

Her bileşen bir klasördür: `components/<id>/`

```
component.json   manifest: id, title, category, description, variants[], fields[], cache{ttl, vary[]}, assets{css, js}
render.php       $props (temizlenmiş), $variant, $component, $ctx değişkenleriyle çalışır
variants/<v>.php varyant işaretlemesi (Render::variant( $component, $variant, $vars ))
style.css        → assets/dist/c/<id>.css  (build)
script.js        → assets/dist/c/<id>.js   (build) — PM.c['<id>'] = function (root) { … }
parts/           (isteğe bağlı) parçalar
```

37 bileşen var:
- **Yapısal:** header, footer, mobile-chrome, announcement-bar, cookie-notice.
- **Mağaza:** archive-body, product-card, product-body, cart-drawer, cart-pages, account-drawer, wishlist-drawer, bank-accounts, order-tracking, campaigns.
- **İçerik:** promo-banner, banner, hero-slider, product-showcase, category-showcase, brand-strip, marquee, trust-boxes, rich-text, image-text, faq, contact, newsletter, spacer.
- **Footer parçaları:** footer-brand, footer-links, footer-help, footer-bottom.
- **Sistem:** popup, push, privacy, blog.

Kurallar:
- **Alan türleri** yalnız `Schema` türleridir. Yeni tür gerekirse `Schema::value()` + `empty_for()` + testleri
  güncellenir. Kimlik tutan alanlar (`term`, `image`, `menu`, `product_source.term/ids`), Yedekle/taşı'daki
  site-arası eşlemeye otomatik girer (`pm_panel_walk_ids`).
- **Önbellek:** `cache.ttl > 0` olan bileşen, props + `vary` gruplarının sürümüyle parça önbelleğine alınır. Çalışma
  zamanı bağlamı (`$ctx`, ör. ürün) taşıyan bileşende `ttl` **0** olmalı.
- **JS:** jQuery yok. Bileşen `data-pm-c="<id>"` öğesi görünür olunca `PM.c[id](el)` bir kez çalışır (`data-pm-eager`
  hemen). Kullanıcı/ürün verisi DOM'a yalnız `textContent` ile yazılır. Metinler `PM.t('anahtar')`.
- **CSS:** değişkenler `--pm-*` (Tokens). Bileşen sınıfları `pm-<kısa>__öğe--durum` (BEM benzeri).
- **Varlık yükleme:** düzende kullanılan bileşenler kendiliğinden pakete girer. Şablonda elle basılan bir bileşen
  (ör. `Render::component` ile `product-showcase`) sayfa türüne göre `pm_request_components` filtresine
  eklenmelidir. Yoksa CSS'i gelmez. Örnek: `inc/woo/filters.php` (sonuçsuz arama / boş kategori).

## 4. Ayarlar, düzenler, metinler

- **Ayarlar:** `pm_settings` seçeneği. Panel şeması: `inc/admin/settings.php` → `pm_admin_schema()`. Her alan
  `$f( 'yol.alt', 'tür', 'Etiket', array(...) )`. Yeni ayar = `defaults.php`'ye varsayılan + şemaya alan. Kayıt
  yalnız değişen anahtarı yazmalı (`Settings::save()` tüm diziyi yazar; önce okuyup birleştirin).
- **Gizli alan** (`'secret' => true`): panelde parola kutusu; dışa aktarmada çıkarılır; içe aktarmada atlanır.
- **Düzenler:** Pivomart → Anasayfa düzeni / Footer düzeni / Diğer sayfa düzenleri — sürükle-bırak sayfa kurucu
  (`assets/admin/layout-editor.js` + `.css`; tasarım `docs/superpowers/specs/2026-10-31-duzen-duzenleyici-v2-design.md`). `page:<ID>` düzeni olan sayfada Elementor içeriği gösterilmez (`page.php`).
- **Metinler:** `inc/texts/*.php` → `'anahtar' => array( 'g' => grup, 'l' => açıklama, 'd' => varsayılan )`. PHP'de
  `pm_txt( 'anahtar', array( 'degisken' => … ) )`, JS'de `PM.t()`. Boş bırakılan metin = o öğe gizli. Yeni
  kullanıcıya görünen her metin buraya eklenir; koda sabit Türkçe metin gömülmez.
- **Ön ayarlar:** `presets/<ad>/settings.json` + `layouts/*.json` → `wp pivomart preset apply <ad>` ya da Demo Kurulum.
- **Yedekle / taşı:** dışa aktarılan dosyada `settings`, `layouts`, `refs` (kategori slug / sayfa yolu / ürün SKU).
  Başka siteye içe aktarmada kimlikler eşlenir; görsel ve menü boşaltılır. Bulunamayanlar raporlanır.

## 5. Yerel geliştirme

```bash
cd ~/Projects/pivomart/dev && docker compose up -d     # site: http://localhost:8090 (yönetim: /wp-admin)
cd ~/Projects/pivomart && npm install                    # bir kez
npm run build        # base + bileşen CSS/JS, ikon sprite'ı, fontlar → theme/pivomart/assets/dist
npm run watch        # değişiklikte yeniden derle
npm test             # birim testleri (beklenen: "geçen: N  kalan: 0")
dev/bin/wp.sh <komut>      # yerel WP-CLI (ör. dev/bin/wp.sh pivomart cache flush)
dev/bin/smoke.sh           # temel sayfalar 200/404 + debug.log'da tema hatası yok
dev/bin/hooks.sh           # WooCommerce kancaları doğru sırada mı
dev/bin/perf.sh            # önbelleksiz üretim süresi + tema varlık boyutları
```

- Yerel kullanıcı bilgileri: `dev/.local-admin.txt` (yalnız yerel; pakete/sohbete konmaz). DB bilgisi `dev/.env`.
- Yerel DB'de Lider kataloğu var (≈23 bin ürün, kategori/marka/menü). **Müşteri, sipariş ve şifre verisi YOK.**
  Görseller canlıdan gelir (`dev/uploads-htaccess`). Katalog tazeleme: `dev/bin/export-catalog.sh` (sunucuda kişisel
  veri olmadan) → `import-catalog.sh`.
- PivoXML eklentisi yerelde `~/Projects/velocity/wordpress/velocity-storefront`'tan salt okunur bağlanır.
- `WP_DEBUG` açık. Tema kaynaklı uyarı kalmamalı (`smoke.sh` denetler).
- **Testler:** `tests/unit/<Ad>Test.php` içinde `function test_…() { t_eq( beklenen, gelen, 'mesaj' ); }`. Koşucu
  `inc/core/*.php`'yi WordPress'siz yükler. Saf mantık `core/`'a yazılıp test edilir, WordPress'e bağlı kısım
  `woo/`'da kalır. Tek dosya: `php tests/unit/run.php Facts`.

## 6. Doğrulama alışkanlığı (zorunlu)

Her değişiklikten sonra:
1. `npm run build`. CSS/JS değiştiyse bu şart; `dist/` git'e girer.
2. `npm test`.
3. `dev/bin/smoke.sh`.
4. Değişen sayfayı tarayıcıda **masaüstü (≈1400 px) ve mobil (375 px)** açıp ölçün ya da ekran görüntüsü alın.
5. PHP için `php -l`.

Örnek tuzak: oran/kutu sorunlarını yalnız ekran görüntüsüyle değil `getBoundingClientRect()` ile ölçün.

## 7. Canlıya alma (liderkirtasiye.com.tr)

> **Yalnız kullanıcı açıkça "canlıya al / yayına al" dediğinde.** Commit'ler yereldir; git push yok.

- Sunucu: `82.26.86.160` (CyberPanel / OpenLiteSpeed), SSH anahtarı `~/.ssh/pivo_new` (root).
- Tema yolu: `/home/liderkirtasiye.com.tr/public_html/wp-content/themes/pivomart`, dosya sahibi **`lider4381`**.
- **Etkin tema alt tema `pivomart-child`** (aynı klasörün yanında). Güncellemeler yine `pivomart/`'a gider; child'a
  dokunulmaz. `theme_mods` → `theme_mods_pivomart-child`.
- WP-CLI: `runuser -u lider4381 -- /usr/local/lsws/lsphp83/bin/php /usr/local/bin/wp-cli.phar <komut>` (public_html'de).
- DB öneki `wpgm_`. Siteye özel Redis object cache var. LiteSpeed Cache etkin, CSS'i birleştirir.

Adımlar (yalnız değişen dosyalar):

```bash
cd ~/Projects/pivomart
git diff --name-only --diff-filter=AM <son-yüklenen-commit> HEAD -- theme/pivomart | sed 's#^theme/##' > /tmp/pm-files.txt
COPYFILE_DISABLE=1 tar --no-xattrs -czf /tmp/pm-deploy.tgz -C theme -T /tmp/pm-files.txt
scp -i ~/.ssh/pivo_new /tmp/pm-deploy.tgz root@82.26.86.160:/tmp/
ssh -i ~/.ssh/pivo_new root@82.26.86.160 'cd /home/liderkirtasiye.com.tr/public_html/wp-content/themes \
  && tar -xzf /tmp/pm-deploy.tgz && chown -R lider4381:lider4381 pivomart && find pivomart -name "._*" -delete \
  && /usr/local/lsws/lsphp83/bin/php -l pivomart/<değişen.php> && rm /tmp/pm-deploy.tgz'
# PHP değiştiyse ~60 sn bekleyin (OPcache), sonra:
ssh … 'cd /home/liderkirtasiye.com.tr/public_html && runuser -u lider4381 -- … wp-cli.phar litespeed-purge all'
```

Sonra canlıda doğrulayın: ilgili sayfa + ana sayfa / kategori / ürün / Hesabım / Sepet 200. Değişen davranışı
tarayıcıda ölçün.

**Sunucu tuzakları (site bozan, yaşandı):**
- `uploads/elementor/css` ya da `/usr/local/lsws/cachedata` içini elle silmeyin.
- DB'den option silmek Redis yüzünden yetmeyebilir.
- Önbellek temizliği yalnız `litespeed-purge all` ile yapılır.
  `purge` yalnız geçersiz kılar, dosyaları silmez. Disk dolduğunda (Lider, 2026-11-07, 101 GB) kullanıcı onayıyla 24 saatten eski
  önbellek dosyaları silindi, site bozulmadı; Lider'de bunu her gece `/etc/cron.d/lider-cache-cleanup` yapar. `.cacheman*` ve `priv` silinmez.
- Woodmart'ın ayarlarına dokunulmaz. Tema yedekte pasif duruyor ve dönüş yolu.

Diğer siteler (faksfotokopi.com): paylaşımlı hosting, SSH yok. Kurulum panelden zip yükleme
(`paket/pivomart-<sürüm>.zip`) + Pivomart → Yedekle / taşı.

## 8. Sürüm ve paket

- Sürüm iki yerde: `theme/pivomart/style.css` (`Version:`) ve `functions.php` (`PM_VERSION`). `PM_VERSION`
  varlık paketi ve parça önbelleği anahtarına girer; değişince önbellek kendiliğinden yenilenir.
- Paket:
  ```bash
  cd theme && COPYFILE_DISABLE=1 zip -qr -X ../paket/pivomart-<sürüm>.zip pivomart -x '*/.DS_Store' '*/._*'
  ```
- Kullanıcıya görünür her değişiklik `docs/pivoxml-entegrasyon.md` §9 sürüm notuna da yazılır; PivoXML'i
  ilgilendiriyorsa ilgili bölüme de.

## 9. Değişmez kurallar

1. **Güvenlik:**
   - Her çıktı kaçışlı (`esc_html`, `esc_attr`, `esc_url`, `wp_kses_post`).
   - Her form nonce'lu + yetki kontrollü.
   - SQL yalnız `$wpdb->prepare` (ya da yalnız tamsayıdan kurulan alt sorgu).
   - URL'ler http(s) ile sınırlı.
   - JS'te kullanıcı verisi `textContent` ile yazılır.
   - Gizli anahtarlar dışa aktarılmaz.
2. **Merchant / yasal:**
   - Kanıtsız indirim ya da sahte aciliyet yok; rozetler yalnız gerçek veriden.
   - Muadil üründe OEM marka yok.
   - Üstü çizili fiyat = son 30 günün en düşüğü.
3. **Tek kaynak:**
   - Kargo eşiği/ücreti WooCommerce'ten, firma bilgisi Facts'ten. Rakamı metne gömmeyin, `{yer_tutucu}` kullanın.
   - Metinler `inc/texts`'te.
4. **Hız:**
   - Sayfa başına tek CSS + tek JS.
   - jQuery'ye yeni bağımlılık yok.
   - Görseller boyutlu (kayma yok).
   - Ağır sorgular `Cache::remember` ile ve sürüm grubuna bağlı.
5. **WooCommerce kancaları korunur:**
   - Standart kancalar kaldırılmaz ya da yeniden tanımlanmaz (PivoXML ve GTM4WP bunlara bağlı).
   - Öncelik tablosu `pivoxml-entegrasyon.md` §3'te.
6. **Mevcut siteleri bozma:** yeni davranış varsayılan olarak eski davranışı korur ya da panelden açılır.
7. **Kullanıcı iletişimi:**
   - Türkçe ve sade.
   - Önce doğrula, sonra "tamam" de.
   - Canlıya alma yalnız açık izinle.
8. **Commit:** Türkçe, `tür(alan): özet` biçimi. Sonuna şu satır eklenir:
   ```
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   ```

## 10. Açık işler / yol haritası (01.11.2026 teslim anı)

| Konu | Durum / kimde |
|---|---|
| Merchant: paket/en az adet fiyatı | Karar verildi: `shop.pack = unit` (sayfada not, beslemede adet fiyatı). Google kuralı tam karşılanmıyor; mağaza sahibi biliyor. Yeniden inceleme talebi mağaza sahibinde (`pivoxml-entegrasyon.md` §11.5) |
| PivoXML canlı 0.64 → 0.68 | PivoXML tarafı (`_global_unique_id` uyarısı) |
| PivoXML düzeltmeleri §11.2–11.9 | PivoXML tarafı (varlıkları gereken sayfada yükleme, Hesabım adres il/ilçe, en az adet > stok, Fiyat Sorunuz besleme, marka eksikleri) |
| faksfotokopi.com | Mağaza sahibi zip ile kurdu/günceller. WordPress site adı hâlâ "Lider Kırtasiye" → düzeltilmeli; min-50 ürünleri için Fiyat gösterimleri ayarı isteğe bağlı açılabilir |
| Sepette ilgi mesajları sayaçları | Lider'de açık; sepete ekleme/favori sayaçları günler içinde dolar (eşik altı gizli) |
| Lider iade sayfasındaki yapay zekâ taslak notu | İçerik; mağaza sahibi silecek |
| Panelden "İç sayfaları taşı" düğmesi | Önerildi. `pm_migrate_pages()` şu an yalnız WP-CLI'dan |
| Woodmart favori listelerinin taşınması | Araç yok (Lider + faksfotokopi) |
| woo-custom-product-addons uyumu | faksfotokopi'de var, temayla denenmedi |
| 19 boş kopya kategori temizliği (Lider) | Önerildi, bekliyor |
| Fırsat ürünleri kuralı | Şu an Woo indirimli fiyatı; PivoXML kampanyası / fiyatı düşenler seçeneği önerildi |
| LiteSpeed media-lazy kapatma | Mağaza sahibi panelden |
| Google ile giriş | Kod canlıda, kapalı; Client ID/Secret girilip açılacak |
| Denetim araçları | Otomatik CSS taraması geçici klasördeydi; gerekirse puppeteer ile 360/390/768/1024/1400 px |

## 11. İlgili belgeler

- `docs/pivoxml-entegrasyon.md`:
  - PivoXML veri sözleşmesi, kanca öncelikleri, Store API
  - fiyat/stok kuralları, sürüm notları
  - faksfotokopi geçişi (§12) ve Lider yapısını aktarma (§13)
- `docs/superpowers/specs/2026-10-30-pivomart-tema-temeli-design.md`: ilk tasarım (bölüm numaraları kod yorumlarında "spec 5A" gibi geçer).
- `docs/superpowers/specs/2026-10-30-popup-design.md`, `docs/superpowers/plans/*`: popup tasarımı ve uygulama planları.
- `docs/DURUM.md`: 30.10 sabahı durum ve ölçümler (tarihsel).
- `docs/gecis-eklenti-listesi.md`: Woodmart'tan geçişte eklenti listesi.

## 12. Teslim paketi (`paket/teslim-0.2.23/`)

| Dosya | Ne için |
|---|---|
| `pivomart-0.2.23.zip` | Ana tema — WordPress → Görünüm → Temalar → Yükle (ya da sunucuda `wp-content/themes/pivomart/`) |
| `pivomart-child-1.0.0.zip` | Alt tema — ana temayla birlikte yüklenir, **etkinleştirilen budur** |
| `pivomart-kaynak-0.2.23.zip` | Tüm depo (git geçmişi dahil `pivomart.bundle`): kaynak CSS/JS, derleme betiği, birim testleri, yerel Docker ortamı, belgeler. Kişisel veri ve şifre dosyaları yok |
| `pivomart-ayarlar-lider-yapisi-faksfotokopi.json` | Lider yapısını başka siteye aktaran ayar yedeği (`pivoxml-entegrasyon.md` §13) |
| `GELISTIRICI-REHBERI.md`, `pivoxml-entegrasyon.md`, `TESLIM.md` | Bu rehber, PivoXML sözleşmesi, teslim özeti |

Depoyu git geçmişiyle açmak: `git clone pivomart.bundle pivomart`.

