# Pivomart'a geçişte eklentiler (Lider)

Kaynak: canlı sitenin 27.10.2026 tarihli etkin eklenti listesi + sayfa kaynağında görülen eklentiler. Geçiş günü liste
yeniden alınıp bu tabloyla karşılaştırılmalı. **Hiçbir eklenti silinmez, yalnız etkisizleştirilir** (geri dönüş için).
Önce sunucudaki test sitesinde denenir.

## Etkin kalacaklar

| Eklenti | Neden |
|---|---|
| WooCommerce | Mağaza. |
| Velocity Storefront (PivoXML) | Tema uyumlu; geçişten önce 0.64.0 → 0.66.0. |
| Pivosearch for WooCommerce | Arama. Geçişte arama kutusuna bağlandığı test edilmeli (tema arama kutusu değişti). |
| SEOPress | Başlık/açıklama/şema; `/kategori/` öneksiz adresler bunun ayarı, aynı kalmalı. |
| LiteSpeed Cache | Sayfa önbelleği + Redis nesne önbelleği kalır. CSS/JS birleştirme, JS erteleme/geciktirme ve görsel lazy-load ayarları kapatılır (tema bunları kendisi yapıyor, çakışabilir). |
| FluentSMTP | Sipariş, stok bildirimi, bülten, havale e-postaları bununla gider. |
| Tosla İşim (`wc_toslaisim`) | Ödeme. Test sitesinde ödeme adımı denenmeli. |
| Woo Custom Product Addons | Ürünlerde ek alan kullanılıyorsa kalır; ürün sayfasında görünüm test edilmeli. |
| WP Consent API | Zararsız; Site Kit kapanınca o da kapatılabilir. |
| Pivoseo Companion | Kendi SEO eklentimiz; kalır. |
| Loco Translate, Classic Editor, Classic Widgets, Advanced Database Cleaner, Flying Pages | Temayla ilgisiz/zararsız; kalabilir. |
| Advanced Custom Fields | Woodmart dışında bir yerde kullanılıyor olabilir; kullanılmadığı doğrulanınca kapatılabilir. |

## Etkisizleştirilecekler (sırasıyla)

| Eklenti | Ne zaman |
|---|---|
| WoodMart Core | Tema etkinleştirilince. Önce: favori listeleri ve stok bildirim listesi aktarılır, `[wd_…]` kısa kodlu sayfalar taşınır (`wp pivomart migrate_pages`). |
| Elementor + Pro Elements | Elementor'la yapılmış sayfalar (Hakkımızda vb.) temaya taşınıp kontrol edildikten sonra. |
| GTM4WP (`duracelltomi-google-tag-manager`) | Tema Ölçüm sekmesi doldurulup GA4/Ads'de olaylar doğrulandığı **anda**. İkisi birlikte açık kalırsa satışlar iki kez sayılır. O zamana kadar GTM4WP açık, tema ölçümü boş. |
| Google Site Kit | Site Kit kendi Google etiketini basıyorsa çift sayım yapar; etiket eklemesi kapatılır ya da eklenti kapatılır (Search Console doğrulaması başka yolla yapılıyorsa). |
