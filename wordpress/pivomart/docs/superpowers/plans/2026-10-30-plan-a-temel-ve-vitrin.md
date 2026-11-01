# Plan A — Pivomart: Geliştirme ortamı, çekirdek, header/footer, ürün kartı, kategori sayfası

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lider kataloğuyla çalışan yerel Docker WordPress'te; bileşen çekirdeği (kayıt, şema, düzen, render, önbellek, varlık paketleme, belirteçler, mağaza bilgileri) + header/mobil/footer + ürün kartı + kategori sayfasıyla gezilebilir, hızlı bir Pivomart teması.

**Architecture:** Klasik PHP tema. `Pivomart\` ad alanında küçük, tek sorumluluklu sınıflar. Saf mantık WordPress'siz test edilir: düz PHP test koşucusu, bağımlılık yok. Bileşenler `components/<id>/component.json` + `render.php` + `variants/*.php` şeklindedir. Varlıklar esbuild ile minify edilir ve sayfa başına tek CSS + tek JS paketine birleştirilir.

**Tech Stack:** PHP 8.1+ (yerel CLI 8.5, sunucu 8.3), WordPress 7.1.3, WooCommerce 11.2.1, Docker (mariadb 11.4, wordpress php8.3-apache, redis 7, wordpress:cli), Node 24 + esbuild.

**Spec:** `docs/superpowers/specs/2026-10-30-pivomart-tema-temeli-design.md`

**Sonraki planlar:**
- **Plan B:** ürün detay sayfası, sepet çekmecesi, sepet/ödeme, pazarlama kancaları, fiyat geçmişi, stok uyarıları, favori/karşılaştırma/hızlı görünüm.
- **Plan C:** içerik bileşenleri, ana sayfa, lider ön ayarı, ayar ekranı, kampanya/iletişim sayfaları, çerez şeridi, performans ve kanca denetimi.

**Kısıtlar:**
- Diskte ~11 GB boş yer var; uploads kopyalanmaz.
- Yerele müşteri, sipariş, yorum, kullanıcı ve `options` verisi gelmez.
- Sunucu tarafında yalnız geçici bir DB oluşturulur, dışa aktarılır, silinir. Canlı DB'ye yazma yapılmaz.
- PHPUnit yerine `tests/unit/run.php` kullanılır (bağımlılık indirmeden aynı amaç).
- Uçtan uca kontroller curl betikleri ve tarayıcı paneliyle yapılır. Playwright Plan C'de, disk izin verirse eklenir.

---

## Dosya haritası

```
package.json                         esbuild betikleri (build, watch)
build.mjs                            components/*/{style.css,script.js} + assets/src → assets/dist (minify)
tests/unit/run.php                   test koşucusu (test_* fonksiyonları, t_eq/t_true)
tests/unit/*Test.php                 saf sınıf testleri
dev/docker-compose.yml               db, wp, redis, cli
dev/.env                             yerel parolalar (git'e girer; yalnız yerel, sır değil)
dev/bin/up.sh                        compose up + bekle
dev/bin/install.sh                   WP kurulum, eklentileri sunucudan kopyala, ayarlar
dev/bin/export-catalog.sh            sunucuda geçici DB → dump → indir → geçici DB sil
dev/bin/import-catalog.sh            dump'ı yerel DB'ye al, URL'leri localhost'a çevir
dev/bin/smoke.sh                     sayfa türleri 200 + PHP uyarısı yok
dev/uploads-htaccess                 yerelde olmayan uploads → canlı siteye 302
theme/pivomart/style.css             tema başlığı
theme/pivomart/functions.php         sabitler + inc/bootstrap.php
theme/pivomart/inc/bootstrap.php     require listesi + kancaların kaydı
theme/pivomart/inc/core/Schema.php   alan tipleri, temizleme (saf)
theme/pivomart/inc/core/Registry.php manifest yükleme/doğrulama (saf + WP önbellek)
theme/pivomart/inc/core/Layout.php   düzen doğrulama, ızgara sınıfları (saf)
theme/pivomart/inc/core/Facts.php    mağaza bilgileri (WP okuma + saf doldurma/hesap)
theme/pivomart/inc/core/Cache.php    içerik sürümleri, parça önbelleği
theme/pivomart/inc/core/Assets.php   paket anahtarı, birleştirme, enqueue
theme/pivomart/inc/core/Settings.php varsayılanlar + pm_settings okuma
theme/pivomart/inc/core/Tokens.php   :root CSS değişkenleri (saf)
theme/pivomart/inc/core/Render.php   bileşen/düzen render hattı
theme/pivomart/inc/core/Icons.php    sprite <use> yardımcı
theme/pivomart/inc/core/Menu.php     menü ağacı, iki seviye + JSON (saf + WP)
theme/pivomart/inc/core/template-tags.php  pm_* şablon fonksiyonları
theme/pivomart/inc/woo/setup.php     Woo desteği, varsayılan parçaların kaldırılması (gerekçeli liste)
theme/pivomart/inc/woo/loop.php      kart döngüsü, rozetler
theme/pivomart/inc/woo/filters.php   kategori sayfası filtre verisi
theme/pivomart/inc/woo/ajax.php      pm_mini_cart (Plan B'de genişler), pm_partial
theme/pivomart/inc/compat/*.php      pivoxml, seopress, litespeed, elementor
theme/pivomart/components/{announcement-bar,header,mobile-chrome,footer,product-card,archive-body}/
theme/pivomart/assets/src/{base.css,base.js}  assets/icons.svg  assets/fonts/
theme/pivomart/{header,footer,index,page,single,404,search,woocommerce}.php
theme/pivomart/woocommerce/content-product.php
```

---

### Task 1: Depo iskeleti, test koşucusu, esbuild

**Files:** Create `package.json`, `build.mjs`, `tests/unit/run.php`, `theme/pivomart/style.css`, `theme/pivomart/functions.php`, `theme/pivomart/index.php`, `theme/pivomart/inc/bootstrap.php`

- [ ] Test koşucusu: `tests/unit/run.php`, `tests/unit/*Test.php` dosyalarını `require` eder ve `test_` ile başlayan tüm fonksiyonları çalıştırır. `t_eq($beklenen, $gercek, $mesaj)` / `t_true($kosul, $mesaj)` hata biriktirir. Çıkış kodu 0/1.

```php
<?php // tests/unit/run.php
declare(strict_types=1);
$GLOBALS['pm_fail'] = 0; $GLOBALS['pm_pass'] = 0;
function t_eq($exp, $act, string $msg = ''): void {
  if ($exp === $act) { $GLOBALS['pm_pass']++; return; }
  $GLOBALS['pm_fail']++;
  fwrite(STDERR, "FAIL {$msg}\n  beklenen: " . var_export($exp, true) . "\n  gelen:    " . var_export($act, true) . "\n");
}
function t_true($c, string $msg = ''): void { t_eq(true, (bool) $c, $msg); }
define('PM_TESTING', true);
define('ABSPATH', __DIR__ . '/');
foreach (glob(__DIR__ . '/../../theme/pivomart/inc/core/*.php') as $f) { require_once $f; }
foreach (glob(__DIR__ . '/*Test.php') as $f) { require_once $f; }
foreach (get_defined_functions()['user'] as $fn) { if (str_starts_with($fn, 'test_')) { $fn(); } }
echo "geçen: {$GLOBALS['pm_pass']}  kalan: {$GLOBALS['pm_fail']}\n";
exit($GLOBALS['pm_fail'] ? 1 : 0);
```

- [ ] Çekirdek dosyalar WordPress'e doğrudan bağımlı olmayacak şekilde yazılır: WP fonksiyonları yalnız `function_exists` korumalı metotlarda kullanılır.
- [ ] `build.mjs`:
  - esbuild ile `theme/pivomart/assets/src/base.{css,js}` ve `theme/pivomart/components/*/style.css|script.js` dosyalarını `theme/pivomart/assets/dist/` altına aynı göreli yolla minify eder (`dist/base.css`, `dist/c/<id>.css` …).
  - JS hedefi `es2019`, IIFE.
  - `--watch` desteği.
- [ ] `package.json` betikleri: `"build": "node build.mjs"`, `"watch": "node build.mjs --watch"`, `"test": "php tests/unit/run.php"`.
- [ ] `npm i -D esbuild` → `npm test` çalışıyor ("geçen: 0") → commit.

### Task 2: Docker ortamı + WordPress kurulumu + eklentiler

**Files:** `dev/docker-compose.yml`, `dev/.env`, `dev/bin/up.sh`, `dev/bin/install.sh`, `dev/uploads-htaccess`

- [ ] **Compose:**
  - Servisler:
    - `db`: `mariadb:11.4`, volume `pm_db`, `utf8mb4`
    - `wp`: `wordpress:php8.3-apache`, port `8090:80`, `WORDPRESS_TABLE_PREFIX=wpgm_`, `WORDPRESS_CONFIG_EXTRA` ile `WP_REDIS_*` + `WP_ENVIRONMENT_TYPE=local` + `DISABLE_WP_CRON=false`; volume `pm_wp:/var/www/html`
    - `redis`: `redis:7-alpine`
    - `cli`: `wordpress:cli-php8.3`, aynı volume'ler, `user: 33:33`
  - Bağlamalar:
    - `../theme/pivomart` → `/var/www/html/wp-content/themes/pivomart`
    - `~/Projects/velocity/wordpress/velocity-storefront` → eklenti (salt okunur)
- [ ] **Yerel eklentiler ve tema:** WooCommerce 11.2.1, Elementor, pro-elements, Woodmart + woodmart-child + woodmart-core, wp-seopress, duracelltomi-google-tag-manager ve pivosearch-woocommerce sunucudan kopyalanır. Kopyalama `rsync -a root@82.26.86.160:/home/liderkirtasiye.com.tr/public_html/wp-content/{plugins/X,themes/Y} dev/wp-content-src/` ile yapılır; `dev/wp-content-src` git'e girmez. Ardından `docker compose cp` ile volume'e konur.
- [ ] **`install.sh`:**
  - `wp core install --url=http://localhost:8090 --title="Lider (yerel)" --admin_user=pmadmin --admin_email=dev@localhost --skip-email`
  - yerel yönetici parolası rastgele üretilir ve `dev/.local-admin.txt` dosyasına yazılır (gitignore'da)
  - eklentiler etkinleştirilir; kalıcı bağlantılar `/%postname%/`
  - tüm e-postalar engellenir (mu-plugin `dev/mu/pm-dev.php`: `pre_wp_mail` → false)
- [ ] **Uploads:** `dev/uploads-htaccess` dosyası `wp-content/uploads/.htaccess` olarak konur:

```apache
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteRule ^(.*)$ https://liderkirtasiye.com.tr/wp-content/uploads/$1 [R=302,L]
```

- [ ] Doğrulama: `curl -sI localhost:8090/wp-login.php` → 200 → commit.

### Task 3: Katalog dışa/içe aktarma (kişisel veri yok)

**Files:** `dev/bin/export-catalog.sh`, `dev/bin/import-catalog.sh`

- [ ] **Dışa aktarma (sunucuda tek SSH oturumu):**
  - `CREATE DATABASE pm_export` ile geçici DB açılır. Her tablo `CREATE TABLE pm_export.T LIKE lide_liderkirtasiye.T` + filtreli `INSERT … SELECT` ile kopyalanır.
  - Tablolar ve filtreler:
    - `wpgm_posts`: `post_type IN ('product','product_variation','page','post','nav_menu_item','cms_block','woodmart_layout','attachment','elementor_library') AND post_status IN ('publish','inherit')`
    - `wpgm_postmeta`: `post_id IN (SELECT ID FROM pm_export.wpgm_posts)`
    - `wpgm_terms`, `wpgm_term_taxonomy`, `wpgm_termmeta`: tamamı
    - `wpgm_term_relationships`: `object_id IN (SELECT ID FROM pm_export.wpgm_posts)`
    - `wpgm_wc_product_meta_lookup`, `wpgm_wc_product_attributes_lookup`, `wpgm_woocommerce_attribute_taxonomies`, `wpgm_woocommerce_shipping_zones`, `wpgm_woocommerce_shipping_zone_locations`, `wpgm_woocommerce_shipping_zone_methods`, `wpgm_woocommerce_tax_rates`, `wpgm_woocommerce_tax_rate_locations`: tamamı
  - Ayrıca bir `pm_export.options_whitelist` tablosu doldurulur. Bu tablo yalnız şu seçenekleri içerir:
    - `woocommerce_currency`, `woocommerce_permalinks`, `woocommerce_calc_taxes`, `woocommerce_prices_include_tax`, `woocommerce_tax_display_shop`, `woocommerce_tax_display_cart`
    - `woocommerce_shop_page_id`, `woocommerce_cart_page_id`, `woocommerce_checkout_page_id`, `woocommerce_myaccount_page_id`
    - `woocommerce_free_shipping_%_settings`, `woocommerce_flat_rate_%_settings`
    - `woocommerce_default_country`, `woocommerce_price_*`
    - `page_on_front`, `show_on_front`, `theme_mods_woodmart-child`
    - `product_cat_children`, `woocommerce_attribute_lookup_enabled`
  - `mysqldump pm_export | gzip > /root/pm_export.sql.gz` → `DROP DATABASE pm_export`.
- [ ] `scp` ile `dev/data/` altına indirilir, sunucudaki dump silinir.
- [ ] **İçe aktarma:**
  - dump yerel DB'ye yüklenir (`wpgm_` tabloları WP kurulumundakilerin üstüne yazılır; `wpgm_users`/`usermeta`/`options` dokunulmaz)
  - whitelist seçenekleri `options`'a `REPLACE` edilir
  - `wp search-replace https://liderkirtasiye.com.tr http://localhost:8090 --skip-columns=guid` yalnız `wpgm_posts`/`wpgm_postmeta` tablolarında çalışır; uploads URL'leri ise canlıya yönlenir
  - `wp wc tool run regenerate_product_lookup_tables`
  - `wp rewrite flush`
- [ ] Doğrulama:
  - `wp post list --post_type=product --format=count` ≈ 23147
  - `wp db query "select count(*) from wpgm_users"` = 1 (yalnız yerel yönetici)
  - `localhost:8090/urun/<bir-slug>/` Woodmart ile 200
- [ ] Commit (betikler).

### Task 4: `Schema` — alan tipleri ve temizleme (TDD)

**Files:** Create `theme/pivomart/inc/core/Schema.php`, Test `tests/unit/SchemaTest.php`

API: `Schema::sanitize(array $fields, array $input, array $ctx = []): array` — her alan için temizlenmiş değer döner, yoksa varsayılanı kullanır.

`$ctx` geri çağırımları (WP'de `Schema::wp_ctx()` doldurur):
- `kses(string): string`
- `attachment_exists(int): bool`
- `menu_exists(int): bool`
- `term_exists(int, string): bool`
- `icons: string[]`
- `lists: array<string,string[]>` (`@card_variants` gibi seçenek listeleri)

- [ ] Testler önce yazılır:

```php
<?php // tests/unit/SchemaTest.php
use Pivomart\Schema;
function test_schema_text_ve_varsayilan() {
  $f = [['key'=>'title','type'=>'text','default'=>'Çok satanlar']];
  t_eq(['title'=>'Çok satanlar'], Schema::sanitize($f, []), 'varsayılan');
  t_eq(['title'=>'Merhaba'], Schema::sanitize($f, ['title'=>"  <b>Merhaba</b>\n"]), 'etiket ve boşluk temizlenir');
  t_eq(['title'=>'Çok satanlar'], Schema::sanitize($f, ['title'=>['dizi']]), 'tip yanlışsa varsayılan');
}
function test_schema_bilinmeyen_anahtar_atilir() {
  $f = [['key'=>'a','type'=>'text','default'=>'']];
  t_eq(['a'=>'x'], Schema::sanitize($f, ['a'=>'x','kotu'=>'y']), 'bilinmeyen atılır');
}
function test_schema_number_sinirlar() {
  $f = [['key'=>'n','type'=>'number','min'=>1,'max'=>24,'default'=>10]];
  t_eq(['n'=>24], Schema::sanitize($f, ['n'=>'99']), 'üst sınır');
  t_eq(['n'=>1], Schema::sanitize($f, ['n'=>-5]), 'alt sınır');
  t_eq(['n'=>10], Schema::sanitize($f, ['n'=>'abc']), 'sayı değilse varsayılan');
}
function test_schema_select_ve_liste() {
  $f = [['key'=>'v','type'=>'select','options'=>['a','b'],'default'=>'a'],
        ['key'=>'c','type'=>'select','options'=>'@cards','default'=>'bordered']];
  $ctx = ['lists'=>['cards'=>['bordered','minimal']]];
  t_eq(['v'=>'b','c'=>'minimal'], Schema::sanitize($f, ['v'=>'b','c'=>'minimal'], $ctx));
  t_eq(['v'=>'a','c'=>'bordered'], Schema::sanitize($f, ['v'=>'z','c'=>'yok'], $ctx), 'izinli değilse varsayılan');
}
function test_schema_link_yalniz_http_veya_goreli() {
  $f = [['key'=>'l','type'=>'link','default'=>['url'=>'','label'=>'','new_tab'=>false]]];
  t_eq('https://a.com/x', Schema::sanitize($f, ['l'=>['url'=>'https://a.com/x']])['l']['url']);
  t_eq('/kategori/kalem/', Schema::sanitize($f, ['l'=>['url'=>'/kategori/kalem/']])['l']['url']);
  t_eq('', Schema::sanitize($f, ['l'=>['url'=>'javascript:alert(1)']])['l']['url'], 'javascript reddedilir');
  t_eq('', Schema::sanitize($f, ['l'=>['url'=>'//evil.com']])['l']['url'], 'protokolsüz dış adres reddedilir');
}
function test_schema_color() {
  $f = [['key'=>'c','type'=>'color','default'=>'primary']];
  t_eq(['c'=>'#df352e'], Schema::sanitize($f, ['c'=>'#DF352E']));
  t_eq(['c'=>'surface'], Schema::sanitize($f, ['c'=>'surface']), 'belirteç adı');
  t_eq(['c'=>'primary'], Schema::sanitize($f, ['c'=>'red;background:url(x)']), 'enjeksiyon reddedilir');
}
function test_schema_image_ve_richtext_ctx() {
  $f = [['key'=>'img','type'=>'image','default'=>0],['key'=>'t','type'=>'richtext','default'=>'']];
  $ctx = ['attachment_exists'=>fn($id)=>$id===5, 'kses'=>fn($s)=>strip_tags($s,'<b>')];
  t_eq(['img'=>5,'t'=>'<b>a</b>'], Schema::sanitize($f, ['img'=>'5','t'=>'<b>a</b><script>x</script>'], $ctx));
  t_eq(0, Schema::sanitize($f, ['img'=>9], $ctx)['img'], 'olmayan ek → 0');
}
function test_schema_product_source() {
  $f = [['key'=>'s','type'=>'product_source','default'=>['type'=>'best_selling','limit'=>10]]];
  $r = Schema::sanitize($f, ['s'=>['type'=>'category','term'=>'12','limit'=>99,'ids'=>['3','x',4]]])['s'];
  t_eq('category', $r['type']); t_eq(12, $r['term']); t_eq(24, $r['limit']); t_eq([3,4], $r['ids']);
  t_eq('best_selling', Schema::sanitize($f, ['s'=>['type'=>'hack']])['s']['type'], 'bilinmeyen tip → varsayılan');
}
function test_schema_repeater() {
  $f = [['key'=>'items','type'=>'repeater','max'=>2,'fields'=>[['key'=>'t','type'=>'text','default'=>'']],'default'=>[]]];
  t_eq(['items'=>[['t'=>'a'],['t'=>'b']]], Schema::sanitize($f, ['items'=>[['t'=>'a'],['t'=>'b'],['t'=>'c']]]), 'max');
}
function test_schema_toggle_icon() {
  $f = [['key'=>'on','type'=>'toggle','default'=>false],['key'=>'i','type'=>'icon','default'=>'truck']];
  t_eq(['on'=>true,'i'=>'truck'], Schema::sanitize($f, ['on'=>'1','i'=>'yok'], ['icons'=>['truck','phone']]));
}
```

- [ ] `npm test` → FAIL (sınıf yok).
- [ ] `Schema.php` yazılır:
  - `namespace Pivomart; final class Schema`
  - `const SOURCE_TYPES = ['latest','best_selling','on_sale','featured','category','brand','tag','ids','upsells','cross_sells','related']`
  - tip başına özel metot; `text` için `trim(strip_tags())` + kontrol karakteri silme
  - `richtext` için `ctx kses` yoksa `strip_tags`
  - `link` URL kuralı: `^https?://` ya da `^/(?!/)`
  - `color` kuralı: `^#[0-9a-f]{6}$` (küçük harfe çevrilir) ya da `^[a-z][a-z0-9-]{0,20}$` belirteç adı
- [ ] `npm test` → PASS → commit.

### Task 5: `Layout` — düzen doğrulama ve ızgara sınıfları (TDD)

**Files:** `theme/pivomart/inc/core/Layout.php`, `tests/unit/LayoutTest.php`

API:
- `Layout::validate(array $raw, callable $has_variant): array`. `$has_variant(string $component, string $variant): bool` kontrolü yapılır; bölüm ≤ 40, öğe ≤ 24; kimlikler `[a-z0-9-]{1,32}` olur (geçersizse `sN`/`iN` üretilir); `span` 1–12 (varsayılan lg 12, md 12, sm 12); `rows` 1–4; `container` ∈ boxed|wide|full; `pad`/`gap` ∈ none|sm|md|lg; `hide` bool. Props temizliği render sırasında Schema ile yapılır; burada yalnız `p` dizisi korunur.
- `Layout::item_classes(array $item): string` → `"pm-i pm-span-lg-8 pm-span-md-12 pm-span-sm-12 pm-rows-lg-2 pm-hide-sm"`.
- `Layout::section_classes(array $section): string` → `"pm-s pm-s--boxed pm-pt-md pm-pb-md pm-gap-md"`.
- `Layout::components(array $layout): array` → kullanılan benzersiz bileşen kimlikleri (paketleme için).

- [ ] Testler:

```php
<?php // tests/unit/LayoutTest.php
use Pivomart\Layout;
function test_layout_dogrulama() {
  $has = fn($c,$v) => $c==='banner' && in_array($v,['overlay','minimal'],true);
  $raw = ['schema'=>1,'sections'=>[[ 'id'=>'S 1!','settings'=>['container'=>'xx','pad'=>['t'=>'lg']],
    'items'=>[
      ['id'=>'i1','c'=>'banner','v'=>'overlay','p'=>['title'=>'A'],'span'=>['lg'=>30,'sm'=>0],'rows'=>['lg'=>9]],
      ['id'=>'i2','c'=>'yok','v'=>'x'],
    ]]]];
  $l = Layout::validate($raw, $has);
  t_eq(1, count($l['sections'][0]['items']), 'bilinmeyen bileşen düşer');
  $it = $l['sections'][0]['items'][0];
  t_eq(['lg'=>12,'md'=>12,'sm'=>1], $it['span'], 'span sınırlanır');
  t_eq(['lg'=>4], $it['rows']);
  t_eq('boxed', $l['sections'][0]['settings']['container'], 'geçersiz container → boxed');
  t_eq('s1', $l['sections'][0]['id'], 'geçersiz kimlik yeniden üretilir');
}
function test_layout_siniflar() {
  $it = ['span'=>['lg'=>8,'md'=>12,'sm'=>12],'rows'=>['lg'=>2],'hide'=>['sm'=>true]];
  t_eq('pm-i pm-span-lg-8 pm-span-md-12 pm-span-sm-12 pm-rows-lg-2 pm-hide-sm', Layout::item_classes($it));
}
function test_layout_bilesen_listesi() {
  $l = ['sections'=>[['items'=>[['c'=>'banner'],['c'=>'hero-slider'],['c'=>'banner']]]]];
  t_eq(['banner','hero-slider'], Layout::components($l));
}
```

- [ ] FAIL → uygulama → PASS → commit.

### Task 6: `Registry` — bileşen manifestleri (TDD)

**Files:** `theme/pivomart/inc/core/Registry.php`, `tests/unit/RegistryTest.php`, `tests/unit/fixtures/components/{ok,bad}/component.json`

API:
- `Registry::validate_manifest(array $m): ?array`. Zorunlu: `id` (`[a-z0-9-]+`), `title`, `category` ∈ layout|header|footer|shop|product|content, en az bir varyant, `fields` dizisi. Alan `type`'ları Schema'nın bildiği tiplerden olmalı. `cache.ttl` int ≥ 0 (varsayılan 0), `assets.css`/`assets.js` bool.
- `Registry::scan(string $dir): array{components: array<string,array>, errors: string[]}`
- WP çalışma zamanında `Registry::all()`: `scan(PM_DIR.'/components')` sonucu tema sürümüyle nesne önbelleğinde tutulur.
- `Registry::has_variant($c,$v)`, `Registry::get($c)`.

- [ ] Testler:
  - geçerli fikstür yüklenir
  - bozuk fikstür (bilinmeyen alan tipi) `errors`'a düşer ve bileşen listede yoktur
  - `has_variant` doğru çalışır
- [ ] FAIL → uygulama → PASS → commit.

### Task 7: `Facts` — mağaza bilgileri (TDD + WP okuma)

**Files:** `theme/pivomart/inc/core/Facts.php`, `tests/unit/FactsTest.php`

Saf API:
- `Facts::fill(string $tpl, array $facts, callable $money): ?string`
  - `{anahtar}` yer tutucuları doldurulur
  - para alanları (`ucretsiz_kargo_esigi`, `kargo_ucreti`, `kalan_tutar`) `$money` ile biçimlenir
  - **herhangi bir yer tutucunun değeri `null` ise `null` döner** (metin gösterilmez)
  - tanınmayan yer tutucular olduğu gibi kalır
- `Facts::progress(float $subtotal, ?float $min, bool $unlocked): ?array`
  - `$min` null ise null
  - `unlocked` veya `subtotal >= min` → `['state'=>'free','remaining'=>0.0,'percent'=>100]`
  - aksi halde `['state'=>'progress','remaining'=>round(min-subtotal,2),'percent'=>(int) floor(subtotal/min*100)]`

WP API:
- `Facts::all(): array` (istek başına statik önbellek). Değerler:
  - `ucretsiz_kargo_esigi`: varsayılan bölgedeki etkin `free_shipping` yönteminin `requires ∈ {min_amount, either}` ise `min_amount`'ı
  - `ucretsiz_kargo_indirim_sonrasi`: `ignore_discounts === 'no'`
  - `kargo_ucreti` ve `kargo_firmasi`: etkin `flat_rate` maliyeti (sayı değilse null) ve başlığı
  - `kesim_saati`, `hazirlik_gunu`, `iade_suresi`, `iade_kargo`: Settings `facts.*`'tan
  - `unvan`, `adres`, `telefon`, `eposta`, `mersis`, `vergi`
  - Varsayılan bölge: Settings `facts.zone_id`; yoksa yöntemi olan ilk bölge.
- `Facts::cart_progress(): ?array` → WC sepet ara toplamı (vergi dahil gösterim ayarına göre) + `apply_filters('vt_cart_free_shipping_unlocked', false)` + `apply_filters('pm_cart_free_shipping_unlocked', …)`.
- Kısa kod `[pm_bilgi anahtar="…"]` (`esc_html`, para alanları `wc_price`).
- Geçersizleme: `woocommerce_shipping_zone_method_added|deleted|status_toggled`, `woocommerce_update_options_shipping_*`, `update_option_woocommerce_free_shipping_*`/`flat_rate_*` (`updated_option` kancasında ad öneki eşleşmesi) ve `pm_settings` güncellemesinde `Cache::bump('settings')` + `do_action('litespeed_purge_all')`.

- [ ] Saf testler:

```php
<?php // tests/unit/FactsTest.php
use Pivomart\Facts;
function test_facts_fill() {
  $m = fn($v) => number_format($v, 2, ',', '.') . ' ₺';
  t_eq('2.500,00 ₺ üzeri kargo bedava', Facts::fill('{ucretsiz_kargo_esigi} üzeri kargo bedava', ['ucretsiz_kargo_esigi'=>2500.0], $m));
  t_eq(null, Facts::fill('{ucretsiz_kargo_esigi} üzeri', ['ucretsiz_kargo_esigi'=>null], $m), 'eksik değer → null');
  t_eq('Hepsijet ile', Facts::fill('{kargo_firmasi} ile', ['kargo_firmasi'=>'Hepsijet'], $m));
  t_eq('{bilinmeyen} kalır', Facts::fill('{bilinmeyen} kalır', [], $m));
}
function test_facts_progress() {
  t_eq(null, Facts::progress(100.0, null, false));
  t_eq(['state'=>'progress','remaining'=>2160.0,'percent'=>13], Facts::progress(340.0, 2500.0, false));
  t_eq(['state'=>'free','remaining'=>0.0,'percent'=>100], Facts::progress(2600.0, 2500.0, false));
  t_eq(['state'=>'free','remaining'=>0.0,'percent'=>100], Facts::progress(10.0, 2500.0, true), 'ürün bazlı ücretsiz kargo');
}
```

- [ ] FAIL → uygulama → PASS → commit.

### Task 8: `Settings` + `Tokens` (TDD)

**Files:** `theme/pivomart/inc/core/Settings.php`, `theme/pivomart/inc/core/defaults.php`, `theme/pivomart/inc/core/Tokens.php`, `tests/unit/TokensTest.php`

- [ ] `defaults.php` tüm ayarların varsayılanlarını döner:
  - **Belirteçler:** `tokens` → `primary #df352e`, `secondary #2c428b`, `text #242424`, `muted #767676`, `surface #ffffff`, `surface2 #f5f6f8`, `border #e6e8ec`, `success #1f9d55`, `danger #d93025`, `radius 10`, `radius_lg 16`, `container 1600`, `font 'Inter'`.
  - **Header:** varyant `search-center` ve props `topbar_menu`, `main_menu`, `cats_menu`, `sticky: true`, `phone: ''`.
  - **Diğer yapısal varyantlar:** `card.variant` = `bordered`, `archive.variant` = `sidebar-left`, `archive.per_page` = 24, `archive.pagination` = `load_more`.
  - **Mobil:** `mobile.bottom_nav: ['home','cats','wishlist','cart','account']`.
  - **Duyuru şeridi:** `announcement.text` = `'{ucretsiz_kargo_esigi} ve üzeri siparişlerde kargo bedava'`.
  - **Mağaza bilgileri:** `facts.*` boş.
- [ ] `Settings::get('header.props.sticky')` noktalı yol okur; `pm_settings` seçeneği (`array_replace_recursive(defaults, kayıtlı)`) istek başına bir kez okunur. `Settings::save(array)` yalnız Plan C ayar ekranı / CLI tarafından kullanılır.
- [ ] `Tokens::css(array $t): string` → `:root{--pm-primary:#df352e;--pm-primary-rgb:223 53 46;…;--pm-radius:10px;--pm-container:1600px;--pm-font:"Inter",system-ui,…}`. Renkler Schema color kuralından geçer; geçersiz renk varsayılana düşer. `--pm-primary-rgb` gibi RGB üçlüleri yarı saydam tonlar için üretilir.
- [ ] Test: geçerli girdi beklenen dizeyi verir; `primary` = `"red;}body{"` → varsayılan renk kullanılır.
- [ ] FAIL → uygulama → PASS → commit.

### Task 9: `Cache` + `Render` + `Assets` (TDD saf kısımlar)

**Files:** `theme/pivomart/inc/core/{Cache,Render,Assets}.php`, `tests/unit/AssetsTest.php`

- [ ] **`Cache`:**
  - `version($group)`: seçenek `pm_ver` dizisinden okunur.
  - `bump($group)`: değeri `time()` yapar.
  - `fragment($key, $ttl, callable $fn)`: Yalnız `wp_using_ext_object_cache()` ve misafir kullanıcıda `wp_cache_get/set($key, 'pivomart', $ttl)` kullanır; aksi halde `$fn()`.
  - Grup sürümleri: `products`, `terms`, `menus`, `settings`.
  - Kancalar:
    - `products`: `woocommerce_update_product`, `woocommerce_product_set_stock`, `woocommerce_product_set_stock_status`, `woocommerce_variation_set_stock`
    - `terms`: `edited_term`, `created_term`, `delete_term`
    - `menus`: `wp_update_nav_menu`
- [ ] **`Render`:**
  - `component(array $item, array $ctx = []): string`
    - Registry'den manifest alınır; props `Schema::sanitize` ile temizlenir.
    - `cache.ttl > 0` ise anahtar `md5(json(item) . vary sürümleri . PM_VERSION)` olur ve `Cache::fragment` kullanılır.
    - `components/<id>/render.php` içinde `$props`, `$variant`, `$item`, `$ctx` değişkenleri kapsamdadır; çıktı `ob_start` ile toplanır.
    - Hata (Throwable) olursa: `WP_DEBUG` açıkken HTML yorumuyla hata, kapalıyken boş dize; site çökmez.
  - `layout(array $layout): string`: bölüm `<section class="…">` + iç `div.pm-grid` + öğeler `<div class="pm-i …">`.
  - `structural(string $id): string`: Settings'teki varyant/props ile yapısal bileşeni render eder.
  - Sayfanın kullandığı bileşenler `Render::used()` ile alınır. Bu liste head'den önce `Assets` tarafından hesaplanır (aşağıda).
- [ ] **`Assets`:**
  - `key(array $ids, string $ver): string` → `substr(sha1(implode(',', sorted ids) . '|' . $ver), 0, 16)`.
  - `concat(array $files): string` → dosyaları `\n` ile birleştirir; olmayanlar atlanır.
  - `for_request(): array` → yapısal bileşenler (her zaman) + şablona göre (arşivde `archive-body`, `product-card`) + yuvalardaki düzenlerin bileşenleri (Plan C). Filtre: `pm_request_components`.
  - `enqueue()`:
    - `wp_enqueue_scripts` önceliği 5'te çalışır.
    - Paket dosyası `uploads/pivomart/cache/<key>.css|js` yoksa yazılır (`wp_mkdir_p`, `file_put_contents` + `LOCK_EX`). Yazılamıyorsa tek tek dosya enqueue edilir.
    - JS `defer` (`wp_script_add_data(…, 'strategy', 'defer')`).
    - Font preload: `<link rel=preload as=font type=font/woff2 crossorigin>`.
    - `wp_add_inline_style` ile `Tokens::css`.
- [ ] Test (`AssetsTest`):
  - `key` sıralamadan bağımsız olmalı ve sürüm değişince değişmeli.
  - `concat` olmayan dosyayı atlamalı.
- [ ] FAIL → uygulama → PASS → commit.

### Task 10: Tema iskeleti, temel CSS/JS, ikon sprite, font

**Files:** `theme/pivomart/{header,footer,index,page,single,404,search,woocommerce}.php`, `theme/pivomart/inc/bootstrap.php`, `theme/pivomart/inc/core/{Icons,template-tags}.php`, `theme/pivomart/assets/src/{base.css,base.js}`, `theme/pivomart/assets/icons.svg`, `theme/pivomart/assets/fonts/`

- [ ] **Tema desteği** (`bootstrap.php`):
  - `title-tag`, `woocommerce` (görsel boyutları: `thumbnail_image_width` 420, `single_image_width` 900)
  - `wc-product-gallery-*` YOK (kendi galerimiz, Plan B)
  - `html5`, `custom-logo`
  - `register_nav_menus(['topbar'=>'Üst şerit','main'=>'Ana menü','cats'=>'Tüm kategoriler','mobile'=>'Mobil menü','footer_1'…'footer_4'])`
- [ ] **`header.php`:**
  - `<!doctype html><html <?php language_attributes(); ?>>`
  - `<head>`: `<meta charset>`, viewport, `wp_head()`
  - `<body <?php body_class(); ?>>` → `wp_body_open()`, atlama bağlantısı, `do_action('pm_before_header')`
  - `echo Render::structural('announcement-bar'); echo Render::structural('header'); echo Render::structural('mobile-chrome');`
  - `do_action('pm_after_header')`, `<main id="pm-main">`
- [ ] **`footer.php`:** `</main>`, `pm_before_footer`, `Render::structural('footer')`, `wp_footer()`.
- [ ] **`base.css`** (≤ 20 KB kaynak):
  - modern reset, `:root` boşluk ölçeği
  - kapsayıcı `.pm-container{max-width:var(--pm-container);padding-inline:clamp(12px,3vw,24px);margin-inline:auto}`
  - ızgara: `.pm-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-flow:dense;gap:var(--pm-gap)}`; `pm-span-{sm,md,lg}-{1..12}`, `pm-rows-*`, `pm-hide-*` medya sorgularıyla
  - tipografi ölçeği, düğmeler `.pm-btn`, `.pm-btn--primary|ghost|link`, form öğeleri
  - çekmece/kaplama `.pm-drawer` (transform ile, `[aria-hidden]` durumları), rozet `.pm-badge`
  - ekran okuyucu `.pm-sr`, odak halkası, `prefers-reduced-motion`
- [ ] **`base.js`** (≤ 6 KB kaynak):
  - `pm.on(selector, event, handler)` (olay delegasyonu)
  - çekmece aç/kapa: odak tuzağı + Esc + `[data-pm-open="id"]`
  - bileşen başlatıcı: `[data-pm-c]` görünür olunca `window.PM.c[id](el)` çağırır (IntersectionObserver)
  - çerezden sepet sayısı ve `pm:cart` olay yolu (Plan B dolduracak)
  - `fetchHTML(url)` + `DOMParser` yardımcıları
- [ ] **İkonlar:** `icons.svg`, yaklaşık 40 Tabler (MIT) ikonun yollarından oluşan bir sprite'tır. Kaynak, yerel olarak `npm i -D @tabler/icons` paketinden alınır; gerekli ikonlar `build.mjs` içinde sprite'a derlenir ve lisans notu eklenir. `Icons::svg('truck', 'pm-ic')` → `<svg class="pm-ic" aria-hidden="true"><use href="…/icons.svg#truck"/></svg>`.
- [ ] **Font:** `npm i -D @fontsource-variable/inter` (OFL). Paketteki `latin` + `latin-ext` woff2 dosyaları `assets/fonts/`'a kopyalanır, `@font-face` ile `font-display: swap` ve `unicode-range` tanımlanır; lisans dosyası eklenir.
- [ ] Tema etkinleştirilir (`wp theme activate pivomart`) → ana sayfa 200, PHP uyarısı yok → commit.

### Task 11: Duyuru şeridi + header (`search-center`) + mega menü

**Files:** `components/announcement-bar/*`, `components/header/*`, `theme/pivomart/inc/core/Menu.php`, `tests/unit/MenuTest.php`

- [ ] **`Menu` (TDD):**
  - `Menu::tree(array $items): array`. Girdi: `{id, parent, title, url, order}` listesi; çıktı: `children` ile iç içe ağaç. Ebeveyni olmayan öğeler köke alınır. `order` sırası korunur.
  - `Menu::cut(array $tree, int $depth): array`. Derinlik dışındaki çocuklar atılır ve `has_more: true` işaretlenir.
  - Testler: üç seviyeli ağaç, yetim öğe, `cut(2)`.
- [ ] **WP tarafı:**
  - `Menu::get(string $location): array` → `wp_get_nav_menu_items` + `Menu::tree`; `Cache::fragment('menu-'.$id.'-'.version('menus'))`.
  - Derin JSON: `Menu::json_url($location)`, `uploads/pivomart/cache/menu-<id>-<sürüm>.json` dosyasını yazar (öğe başına yalnız `t`, `u`, `c` alanları).
- [ ] **`announcement-bar`:**
  - props: `text` (Facts yer tutuculu), `link`, `closable`
  - Sepette ürün varken metin istemcide "kalan tutar" ile değişir (Plan B; burada statik metin + `data-pm-c`).
  - `Facts::fill` null dönerse şerit hiç basılmaz.
- [ ] **`header` (`search-center` varyantı):**
  - Üst satır: topbar menüsü solda, telefon/iletişim sağda (Facts `telefon`).
  - Orta satır:
    - logo (`custom_logo` ya da `pm_settings.brand.logo`; `width`/`height` öznitelikli)
    - arama formu `<form role="search" action="/" method="get" class="pm-search">` + kategori seçici (`product_cat`'ten ilk seviye, `name="product_cat"`) + `<input type="search" name="s">` + `<input type="hidden" name="post_type" value="product">`
    - ikonlar: hesap (girişliyse "Hesabım"), favoriler (sayaç `data-pm-count="wishlist"`), sepet (sayaç `data-pm-count="cart"`, `data-pm-open="cart"`)
  - Alt çubuk: "Tüm Kategoriler" düğmesi (dikey açılır panel, ilk iki seviye sunucuda; daha derini hover/tıklamada JSON'dan) + `main` menüsü yatay.
  - Yapışkanlık: `position:sticky` + kaydırınca `.is-stuck` sınıfı ile küçülme (IntersectionObserver ile gözcü).
  - Erişilebilirlik: menü düğmeleri `aria-expanded`/`aria-controls`.
  - Varyant dosyaları `two-row.php` ve `compact.php` aynı veriyle daha sade düzenlerdir; Plan A'da `search-center` tam, diğer ikisi çalışır ama sade.
  - **Pivosearch uyumu:** form standart, Pivosearch widget'ı `input[name=s]`'e bağlanabilir. Yerelde widget domain kilidi nedeniyle çalışmayabilir; formun JS'siz çalışması yeterlidir.
- [ ] MenuTest PASS, sayfa 200, menü açılıyor (tarayıcı paneliyle ekran görüntüsü) → commit.

### Task 12: Mobil (`mobile-chrome`) + footer

**Files:** `components/mobile-chrome/*`, `components/footer/*`

- [ ] **`mobile-chrome`:**
  - < 1024 px'te görünür: mobil header (menü düğmesi, logo, arama düğmesi, sepet).
  - Soldan çekmece: "Kategoriler" ve "Menü" sekmeleri. Kategoriler, `cats` menüsünün JSON'undan katman katman gezinme ile kurulur (geri düğmeli).
  - Alt gezinme çubuğu: Settings `mobile.bottom_nav` öğeleri; ikon + etiket + sayaç; `env(safe-area-inset-bottom)`.
- [ ] **`footer` (`columns` varyantı):**
  - Kurumsal sütun: logo, kısa metin, Facts `unvan` / `adres` / `telefon` / `eposta`; eksikse o satır basılmaz.
  - `footer_1..3` menü sütunları; sosyal bağlantılar; ödeme logoları alanı (Plan C'de görsel seçimi).
  - Alt şerit: `© yıl unvan` + yasal sayfa bağlantıları.
  - `centered` ve `minimal` varyantları.
- [ ] Mobil görünüm (`resize_window` mobile) ekran görüntüsü → commit.

### Task 13: Ürün kartı + döngü + rozetler

**Files:** `components/product-card/*`, `theme/pivomart/woocommerce/content-product.php`, `theme/pivomart/inc/woo/{setup,loop}.php`, `tests/unit/BadgesTest.php`

- [ ] **`Badges::for(array $p, array $cfg): array` (saf, TDD).**
  - Girdi: `{on_sale, regular, price, created_ts, now_ts, stock_status, stock_qty, free_shipping_flag, price_dropped_30d, best_seller}`, `{new_days: 30, low_stock: 5, free_min: ?float}`.
  - Çıktı sırası: `sale` (%), `new`, `free_shipping`, `best_seller`, `price_drop`, `low_stock`, `out_of_stock`. Tükendiyse yalnız `out_of_stock`, diğerleri gösterilmez. En fazla 3 rozet.
  - İndirim yüzdesi: `round((regular - price) / regular * 100)`, `regular <= 0` ise yok.
  - Testler: indirim yüzdesi, yeni ürün sınırı, tükendiğinde tek rozet, ≥ eşik → `free_shipping`, ilk 3 sınırı.
  - `price_drop` ve `best_seller` verisi Plan B'de gelir; Plan A'da false geçilir.
- [ ] **`content-product.php`:** `wc_get_template_part('content','product')` çağrılarını kart bileşenine yönlendirir: `echo Render::component(['c'=>'product-card','v'=>Settings::get('card.variant'),'p'=>[]], ['product'=>$product]);`
- [ ] **Kart (`bordered` varyantı) işaretlemesi:** `<li class="pm-card …" data-pm-c="product-card">`.
  - `do_action('woocommerce_before_shop_loop_item')`
  - Görsel kutusu: oran 1:1, `object-fit: contain`. İlk görsel `wp_get_attachment_image(..., 'woocommerce_thumbnail', ['loading'=>'lazy','decoding'=>'async','sizes'=>…])`. İkinci galeri görseli yalnız `(hover:hover)` cihazlarda görünür; `loading=lazy`.
  - Rozetler; eylem düğmeleri (favori, hızlı görünüm — Plan B'de çalışır, burada `data-` öznitelikleriyle basılır).
  - `do_action('woocommerce_before_shop_loop_item_title')` (Woo varsayılanları kaldırıldı, bkz. `setup.php`)
  - Marka (Plan B'deki merchant kuralıyla; burada `product_brand` terimi ya da `_vst_brand`)
  - Başlık `<h3 class="pm-card__t"><a href>` (2 satır kırpma)
  - `do_action('woocommerce_shop_loop_item_title')`, `do_action('woocommerce_after_shop_loop_item_title')` (puan + fiyat Woo'dan gelir; fiyat HTML filtresi korunur)
  - `woocommerce_template_loop_add_to_cart()` Woo'nun kendi bağlantısıdır; böylece `woocommerce_loop_add_to_cart_link`/`_args` filtreleri (PivoXML min adet, GTM4WP) çalışır. Görünümü CSS ile düğmeye çevrilir.
  - `do_action('woocommerce_after_shop_loop_item')`
- [ ] **`setup.php`'de kaldırılanlar** (gerekçeli yorum bloğuyla):
  - `woocommerce_before_shop_loop_item_title`: `woocommerce_show_product_loop_sale_flash` (10) ve `woocommerce_template_loop_product_thumbnail` (10) → kart kendi görsel/rozetini basar
  - `woocommerce_before_shop_loop_item`: `woocommerce_template_loop_product_link_open` (10)
  - `woocommerce_after_shop_loop_item`: `woocommerce_template_loop_product_link_close` (5) ve `woocommerce_template_loop_add_to_cart` (10) → kart butonu doğru yerde kendisi çağırır
  - `woocommerce_shop_loop_item_title`: `woocommerce_template_loop_product_title` (10) → kart başlığı
- [ ] **AJAX sepete ekle (basit ürün):** Woo'nun `add-to-cart.js`'i yerine `base.js`'te küçük işleyici:
  - `.add_to_cart_button.ajax_add_to_cart` tıklanınca `POST ?wc-ajax=add_to_cart` (`product_id`, `quantity`)
  - başarıda `document.dispatchEvent(new CustomEvent('pm:cart'))`
  - jQuery varsa `jQuery(document.body).trigger('added_to_cart', [fragments, hash, $btn])`
  - Woo'nun `wc-add-to-cart` betiği arşivde kaldırılır.
- [ ] Bir kategori sayfası 200, kartlar görünüyor, sepete ekle → `wc-ajax` 200 → commit.

### Task 14: Kategori sayfası (`archive-body`): filtreler, araç çubuğu, AJAX gezinme, daha fazla yükle

**Files:** `components/archive-body/*`, `theme/pivomart/inc/woo/filters.php`, `theme/pivomart/inc/woo/ajax.php`, `theme/pivomart/woocommerce.php`

- [ ] **`woocommerce.php`:**
  - `is_product()` ise Plan B'nin `product-body`'si (şimdilik `woocommerce_content()`).
  - Arşivde `Render::structural('archive-body')`.
- [ ] **Bölgeler:**
  - `[data-pm-region="head"]`: ekmek kırıntısı, `h1`, alt kategori çipleri
  - `[data-pm-region="filters"]`
  - `[data-pm-region="toolbar"]`: `woocommerce_result_count` + `woocommerce_catalog_ordering` Woo'dan; sayfa başına; ızgara/liste
  - `[data-pm-region="products"]`: `woocommerce_product_loop_start` … döngü … `loop_end`
  - `[data-pm-region="pagination"]`
  - `[data-pm-region="desc"]`: kategori açıklaması, Lider'de altta
- [ ] **Kancalar:** `woocommerce_before_main_content`, `woocommerce_archive_description`, `woocommerce_before_shop_loop`, `woocommerce_after_shop_loop`, `woocommerce_no_products_found`, `woocommerce_after_main_content` sırasıyla çağrılır. Varsayılan parçalar yalnız aynı yerde eşdeğerimiz varsa kaldırılır ve `setup.php`'de listelenir.
- [ ] **`filters.php` (`Filters::data()`):**
  - Alt kategoriler: geçerli kategorinin çocukları, sayıyla (`product_cat` `count`).
  - Marka: geçerli sorgudaki ürünlerin markaları + sayıları. Tek SQL: `term_relationships` × geçerli kategori ürünleri; `Cache::fragment` ile `terms` + `products` sürümüne bağlı, 1 saat.
  - Fiyat aralığı: `wc_product_meta_lookup` min/max (geçerli kategori).
  - Stok: "Stokta olanlar".
  - Öznitelikler: `wc_get_attribute_taxonomies()` + `woocommerce_attribute_lookup` tablosundan geçerli kategoriye göre sayılar.
  - URL'ler Woo parametreleriyle kurulur: `filter_<attr>=a,b`, `min_price`, `max_price`, `stock_status=instock`. Marka için `product_brand` sorgu değişkeni yerelde doğrulanır; Woo'nun kendi parametresi ne ise o kullanılır.
  - `woocommerce_product_query` kancasıyla `stock_status` ve marka sorguya uygulanır (Woo kendisi yapmıyorsa).
- [ ] **Hızlı filtre çipleri:**
  - "İndirimde": `?pm_quick=sale` → `post__in` = `wc_get_product_ids_on_sale()`
  - "Stokta": `stock_status=instock`
  - "Kargo bedava": `min_price` = Facts eşiği
  - "Yeni": `orderby=date`

  Hepsi `woocommerce_product_query`'de uygulanır.
- [ ] **AJAX gezinme (`base.js` + bileşen `script.js`):**
  - Filtre bağlantıları/formları, sıralama, sayfalama tıklanınca `fetch(url + 'pm_partial=1')` yapılır.
  - Yanıt `DOMParser` ile ayrıştırılır, aynı `data-pm-region` elemanları değiştirilir; `history.pushState`; `popstate` desteklenir.
  - Yükleniyor durumu `aria-busy` ile gösterilir.
  - `pm_partial=1` iken `header.php`/`footer.php` kısa kabuk basar (header/footer bileşenleri render edilmez; `wp_head`/`wp_footer` yine çağrılır).
- [ ] **Daha fazla yükle:** `pagination=load_more` iken düğme sonraki sayfa URL'sini aynı yöntemle alır, ürünleri listeye ekler ve düğmeyi günceller. Adres `history.replaceState` ile sayfa numarasına güncellenir.
- [ ] **Mobil:** filtre paneli `offcanvas` çekmecesine dönüşür ("Filtrele" düğmesi).
- [ ] **Doğrulama (tarayıcı paneli):**
  - kategori sayfası, marka filtresi, fiyat filtresi, sıralama ve daha fazla yükle çalışıyor
  - adres güncelleniyor; geri tuşu çalışıyor
  - konsol hatası yok
- [ ] Commit.

### Task 15: Uyumluluk dosyaları + duman testi + ilk ölçüm

**Files:** `theme/pivomart/inc/compat/{pivoxml,seopress,litespeed,elementor}.php`, `dev/bin/smoke.sh`, `dev/bin/ttfb.sh`

- [ ] **`compat/pivoxml.php`:**
  - `get_template()` kontrollerinde Woodmart'a bağlı davranışlar için tema tarafında `vt_cart_free_shipping_unlocked` filtresi uygulanır (Facts::cart_progress).
  - PivoXML ürün bazlı ücretsiz kargo (`_vst_free_shipping`) karttaki `free_shipping_flag` verisine bağlanır.
- [ ] **`compat/seopress.php`:** SEOPress ekmek kırıntısı fonksiyonu varsa (`seopress_display_breadcrumbs`) o kullanılır, yoksa `woocommerce_breadcrumb()`.
- [ ] **`compat/elementor.php`:** Elementor ile düzenlenmiş sayfada `page.php` tam genişlik kapsayıcı kullanır; `elementor/theme/register_locations` desteklenmez (gerek yok).
- [ ] **`dev/bin/smoke.sh`:** Şu URL'ler için HTTP 200 ve gövdede `Fatal error|Warning:|Notice:|Deprecated:` geçmediği kontrol edilir: ana sayfa, `/magaza/`, bir kategori, bir alt kategori, bir marka, bir ürün, `/sepet/`, `/odeme/`, `/hesabim/`, `/?s=kalem&post_type=product`, `/yok-boyle-sayfa/` (404 bekleniyor).
- [ ] **`dev/bin/ttfb.sh`:** Aynı 5 URL için önbelleksiz (her istekte `?nocache=<rastgele>` ve LiteSpeed yok) 10 tekrarın ortalama TTFB'si ölçülür; tema `woodmart-child` ve `pivomart` arasında `wp theme activate` ile değiştirilerek karşılaştırılır. Sonuç `docs/olcumler.md` dosyasına yazılır.
- [ ] `npm test` + `smoke.sh` geçer → ölçüm sonuçları kaydedilir → commit.
