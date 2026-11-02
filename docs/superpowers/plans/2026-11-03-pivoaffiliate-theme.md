# PivoAffiliate Teması (Faz 1) Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pivomart'ın alt teması PivoAffiliate: harici (Amazon) ürünler için yeni ürün detayı, "Amazon'dan satın al"
kartı, sepetsiz yapı, ortaklık açıklaması, TR/EN dil paketi; PivoXML'in dağıtacağı zip.

**Architecture:** `wordpress/pivoaffiliate/` (Template: pivomart). Pivomart'a iki filtre eklenir (`pm_asset_files`,
`pm_admin_schema`) — alt tema CSS/JS'ini Pivomart'ın tek paketine, ayarlarını Pivomart paneline ekler. Detay sayfası
`woocommerce/content-single-product.php` geçersiz kılınarak `parts/*.php` ile basılır; veri `_pa_*` ürün metalarından
(spec'teki sözleşme) okunur, boş bölüm basılmaz. Dil: `pm_texts` filtresiyle Pivomart + alt tema metin varsayılanları.

**Tech Stack:** WordPress 6.5+, WooCommerce, PHP 8.1+, esbuild (Pivomart'ın node_modules'ü), Pivomart bağımlılıksız PHP
test koşucusu tarzı.

Spec: `docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md`.

---

### Task 1: Pivomart uzantı noktaları (0.2.27)

**Files:** `wordpress/pivomart/theme/pivomart/inc/core/Assets.php` (paths), `inc/admin/settings.php` (pm_admin_schema
dönüşü), `style.css` + `functions.php` + `apps/web/src/lib/storefront/theme.ts` (sürüm), `docs/pivoxml-entegrasyon.md` §9.

- [ ] `Assets::paths()` dönüşünü `function_exists('apply_filters') ? (array) apply_filters('pm_asset_files', $files, $ext, $ids) : $files` yap.
- [ ] `pm_admin_schema()` dönüşünü `(array) apply_filters('pm_admin_schema', array(...))` yap.
- [ ] Sürüm 0.2.27 (3 yer) + §9 notu. `npm test` geçmeli.

### Task 2: Alt tema iskeleti + yerel ortam

**Files:** `wordpress/pivoaffiliate/{style.css,functions.php,screenshot.png}`, `inc/*.php` yükleyici,
`wordpress/pivomart/dev/docker-compose.yml` (wp + cli servislerine `../../pivoaffiliate` bağlama).

- [ ] style.css (`Template: pivomart`, Version 0.1.0), functions.php (`PA_VERSION`, `PA_DIR`, `PA_URI`, `inc/` yükle;
  Pivomart yoksa yönetici uyarısı).
- [ ] Docker'a bağla, `wp theme activate pivoaffiliate`, ana sayfa 200 + debug.log temiz.

### Task 3: Veri yardımcıları + testler

**Files:** `inc/data.php`, `tests/run.php`, `tests/DataTest.php`.

- [ ] `pa_json_list($raw)`, `pa_meta_list($id,$key)`; `pa_highlights`, `pa_pros`, `pa_cons`, `pa_best_for`, `pa_specs`,
  `pa_videos`, `pa_faq` — doğrulanmış/temizlenmiş diziler (bozuk/boş → []), `pa_is_affiliate($product)`.
- [ ] Test: bozuk JSON, yanlış şekil, boş metin süzme, ton normalizasyonu. `php tests/run.php` → kalan 0.

### Task 4: Dil paketleri + metinler

**Files:** `inc/i18n.php`, `lang/tr.php`, `lang/en.php`.

- [ ] `pa_lang()` = `pa.lang` ayarı || `get_locale()` ilk 2 harf; `pm_texts` filtresi: alt tema anahtarlarını ekle,
  seçili dil paketiyle `d` varsayılanlarını değiştir (paket yoksa en, o da yoksa Pivomart TR).
- [ ] Alt tema anahtarları: pa_buy, pa_buy_note, pa_card_buy, pa_disclosure, pa_updated, pa_highlights, pa_pros,
  pa_cons, pa_review, pa_toc, pa_specs, pa_videos, pa_faq, pa_best_for, pa_watch_on, pa_related.
- [ ] en.php: affiliate sitesinde görünen Pivomart anahtarlarının İngilizcesi (site.php + genel.php + urun.php'nin
  liste/arama/arşiv/footer kısmı; sepet.php hariç).

### Task 5: Ayarlar

**Files:** `inc/settings.php`.

- [ ] `pm_admin_schema` filtresiyle "Affiliate" sekmesi: pa.lang (select: otomatik/tr/en), texts.pa_buy,
  texts.pa_card_buy, texts.pa_disclosure, pa.videos (toggle), pa.updated (toggle). Varsayılanlar `pa.*` için
  `Settings::get` default parametresiyle.

### Task 6: Sepetsiz yapı + bağlantılar + şema

**Files:** `inc/shop.php`, `inc/links.php`, `inc/schema.php`.

- [ ] Sepet/ödeme/hesap sayfası → ana sayfa 302; `woocommerce_is_purchasable` false; gövde sınıfı `pa-site` + CSS ile
  header sepet/hesap/favori öğeleri gizli; Merchant beslemesi kapalı.
- [ ] `woocommerce_loop_add_to_cart_link` + tekil buton: harici üründe `target=_blank rel="sponsored nofollow noopener"`,
  metin `pa_card_buy`/`pa_buy`.
- [ ] Product JSON-LD'den offers/aggregateRating/review çıkar (Pivomart Schema filtresi ya da WooCommerce
  `woocommerce_structured_data_product`).

### Task 7: Ürün detay şablonu + parçalar

**Files:** `woocommerce/content-single-product.php`, `parts/{hero,highlights,pros-cons,review,specs,videos,faq,sticky-cta}.php`.

- [ ] Şablon: WooCommerce before/after kancaları korunur; harici olmayan üründe Pivomart şablonuna düş
  (`wc_get_template` ile ebeveyn dosyası). Sıra: hero → highlights → pros-cons → review (+içindekiler) → specs → videos
  → faq (+FAQPage JSON-LD) → `pm_part_related()` → sticky-cta.
- [ ] Tüm çıktı kaçışlı; boş veri → bölüm yok.

### Task 8: Varlıklar

**Files:** `assets/src/pa.css`, `assets/src/pa.js`, `build.mjs`, `inc/assets.php`.

- [ ] Pivomart tasarım belirteçleriyle (CSS değişkenleri) stil: iki sütun hero, kart ızgarası, artı/eksi, tablo, SSS,
  mobil yapışkan çubuk (IntersectionObserver), içindekiler bağlantıları; jQuery yok.
- [ ] esbuild (Pivomart node_modules) → `assets/dist/pa.css|js`; `pm_asset_files` ile her sayfa paketine.

### Task 9: Örnek veri + görsel doğrulama

**Files:** `wordpress/pivoaffiliate/dev/sample-product.php` (WP-CLI eval-file).

- [ ] Harici örnek ürün + tüm `_pa_*` metaları; detay masaüstü 1400 px ve mobil 375 px ekran görüntüsü; konsol ve
  debug.log temiz; /cart → ana sayfa; kart butonu rel/target; dil en/tr geçişi.

### Task 10: Paket + belgeler

**Files:** `scripts/build-pivoaffiliate.sh`, `apps/web/src/lib/storefront/theme.ts` (`PIVOAFFILIATE_THEME_VERSION`),
`wordpress/pivoaffiliate/CLAUDE.md`, kök `CLAUDE.md`.

- [ ] Sürüm 3 yerde eşleşme denetimi, build + test, zip → `apps/web/public/wp/pivoaffiliate-<v>.zip`.
- [ ] Pivomart zip'i de 0.2.27 ile yeniden üret. Commit (deploy ayrıca kullanıcı onayıyla).
