# CLAUDE.md — PivoAffiliate (Pivomart alt teması, affiliate mağaza)

Tasarım: `docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md`. Ebeveyn tema kuralları (`wordpress/pivomart/CLAUDE.md`)
burada da geçerli: çıktı kaçışlı, jQuery yok, sayfa başına tek CSS/JS paketi, sürüm/paket disiplini.

## Ne yapar
- Ürünler WooCommerce **harici (external)** ürün; buton `product_url` = Amazon ortaklık kimlikli link, yeni sekme,
  `rel="sponsored nofollow noopener"`. Satış yok: sepet/ödeme/hesap → ana sayfa, `woocommerce_is_purchasable` false,
  header/mobil sepet+hesap CSS ile gizli (favoriler kalır).
- Ürün detayı `woocommerce/content-single-product.php` (harici olmayanda Pivomart şablonu) → `parts/` sırası: hero,
  highlights, pros-cons, review (+içindekiler, ≥3 H2), specs, videos, faq (+FAQPage), Pivomart benzer ürünler, sticky-cta.
  Boş veri → bölüm yok. Veri `_pa_*` metalarından (`inc/data.php`, sözleşme spec'te).
- **Güvenli mod** (Amazon Ortaklık sözleşmesi + telif): fiyat, Amazon puanı/yorum sayısı ve birebir Amazon yorumu YOK;
  Product JSON-LD'den offers/aggregateRating/review çıkarılır; her sayfada ortaklık açıklaması (`pa_disclosure`).

## Pivomart'a bağlandığı yerler (0.2.27+)
`pm_asset_files` (pa.css/js tek pakete), `pm_admin_schema` ("Affiliate" sekmesi), `pm_default_settings` (`pa.*`),
`pm_texts` (dil paketleri + kendi `pa_*` anahtarları). Pivomart'ın `pm_product_gallery()` ve `pm_part_related()` fonksiyonları kullanılır.

## Dil
`pa.lang` (auto = WordPress dili). `lang/tr.php`, `lang/en.php`; paketi olmayan dil → İngilizce. Pivomart'ın sitede görünen
metinleri de pakette (sepet/ödeme hariç). Yeni Pivomart ön yüz metni = `inc/texts` anahtarı + en.php çevirisi (koda Türkçe gömme).
Dil değişince Pivomart önbelleği temizlenmeli (panelden kaydetmek temizler; WP-CLI: `pivomart cache flush`).

## Komutlar
```bash
node build.mjs                      # assets/src → assets/dist (Pivomart'ın esbuild'i)
php tests/run.php                   # "kalan: 0"
bash ../../scripts/build-pivoaffiliate.sh   # sürüm denetimi + build + test + zip → apps/web/public/wp/
```
Yerel: `wordpress/pivomart/dev` (docker, temalar bağlı) → `bin/wp.sh theme activate pivoaffiliate`,
örnek ürün `bin/wp.sh eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/sample-product.php`. İş bitince
`theme activate pivomart` (Pivomart geliştirme ortamı paylaşımlı).

Sürüm 3 yerde: `style.css` Version, `functions.php` PA_VERSION, `apps/web/src/lib/storefront/theme.ts` PIVOAFFILIATE_THEME_VERSION.
