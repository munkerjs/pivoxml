# AI Mağaza Kurucu — Pivomart'a tam uyum (tasarım)

Tarih: 2026-11-01 · Durum: onaylandı (kullanıcı) · İlgili: `marketing/store-builder/*`, `lib/storefront/*`, `lib/ai/storeBuilder.ts`,
`wordpress/pivomart` (tema), `wordpress/velocity-storefront` (eklenti `VST_Pivomart`, `VST_Builder`, `VST_Seo`).

## Kararlar (kullanıcı)

1. Kurucu YALNIZ Pivomart kurar. Elementor/ProElements/SeoPress kurulmaz; Elementor sayfa üreticisi ve velocity önizleme çizimi kurucudan
   çıkar. Mevcut velocity-theme siteleri çalışmaya devam eder (güncelleme her siteye kendi temasının paketini gönderir).
2. Ana sayfa = hazır Pivomart şablonu (demo-market/moda/kirtasiye/elektronik/lider) + AI uyarlama; sihirbazda bölüm sırası/aç-kapa/varyant/metin.
3. Önizleme = gerçek site, bakım modunda; panelde masaüstü/mobil iframe (önizleme belirteci bakım modunu 1 sa aşar); "Mağazayı aç" bakımı kapatır.
4. TÜM bileşenler AI ile doldurulabilir — içerikleri dahil: hero slaytları, promo banner (kaynak: kategori/marka/ürünler), ürün vitrini +
   sekmeleri, kategori vitrini öğeleri, marka şeridi, kayan bant, güven kutuları, SSS, zengin metin, duyuru, alt bilgi, liste sayfaları.
5. Giriş: niş metni + ÇOKLU marka / kategori / ürün seçimi (+ fiyat aralığı, yalnız stoklu, hedef adet). AI "katalog özeti" üzerinden analiz eder.
6. AI yazar: kategori açıklaması + SEO başlık/açıklama, marka açıklaması + SEO, sayfa meta bilgileri (ana sayfa, listeler, kurumsal/yasal).
7. SEO = Pivomart'a dahili hafif katman (Rank Math/SeoPress/Yoast varsa geri çekilir).

## Mimari

**Paket:** panel tek bir Pivomart paketi üretir → eklenti `POST /pivomart/apply` → temanın `pm_apply_package()`:
`{ settings{path:v} (yönetici + ek şema), texts{key:v}, layouts{slot:layout}, pages{slug:layout}, menus[{location,items}], site{name,
tagline,icon}, images{ref:url} }`. Önce TAMAMI doğrulanır (geçersiz → hiçbir şey yazılmaz, 422 + ayrıntı); `{url}` / `@img:<ref>` görselleri
medya kütüphanesine indirilir; `@cat:<slug>`, `@brand:<slug>`, `@page:<slug>`, `@sku:<sku>` başvuruları yerel kimliklere çözülür; düşen/
düzeltilen her öğe raporlanır. Şablonlar siteden okunur (`GET /pivomart/presets`) — tek kaynak tema.

**Katalog özeti (saf, AI yok):** seçilen ürünlerden marka/kategori dağılımı, fiyat aralıkları, stok, görselli/görselsiz, güçlü ürünler;
her ürün/kategori/marka numaralı. AI yalnız numaralarla başvurur; numara dışı yanıt atılır.

**AI aşamaları:** (1) plan: kimlik, şablon, renk tokenları, kategori ağacı, bölümler + tüm bileşen içerikleri ve kaynakları;
(2) içerik: kategori/marka açıklama + SEO, sayfa metaları, yasal metinler (mevcut); (3) görseller: hero/banner AI (Banner Yönetimi modeli)
ya da ücretsiz "ürün fotoğraflı banner" (promo-banner görselsiz + kaynak). Merchant süzgeci (`claimWarnings`, `merchantFacts`) her metinde.

**Kurulum sırası:** provision (WooCommerce + Pivomart, bakım açık) → Woo ayarları (kargo bölgesi+firma adı, BACS, satıcı) → kategori/marka
terimleri (açıklama + SEO) → ürün yayını (kategori + `product_brand`) → kimlik çözümü → görseller → paket uygula → sayfalar + meta →
kontrol (ana sayfa 200, düşen bileşen yok) → önizleme. Her adım tekrar-güvenli; yarıda kalan kaldığı yerden.

**Dahili SEO (tema):** `document_title_parts`, meta description, canonical, OG/Twitter, JSON-LD (Organization, WebSite+SearchAction,
BreadcrumbList, CollectionPage; Product JSON-LD eklentide — tekrarlanmaz). Depo: post/term meta `_pm_seo_title|_pm_seo_desc|_pm_seo_image|
_pm_seo_noindex`. Eklenti `VST_Seo` üçüncü arka uç `pivomart` (Rank Math/SeoPress yoksa ve tema Pivomart ise).

## Parçalar

1. Tema 0.2.24 + eklenti 0.69.0: `pm_apply_package`, `/pivomart/apply`, `/pivomart/presets`, dahili SEO + `VST_Seo` pivomart arka ucu,
   bakım önizleme belirteci, terim açıklaması yazımı, `product_brand` ataması.
2. Panel çekirdeği (saf + test): katalog özeti, AI planlayıcı, paket oluşturucu, içerik yazarları.
3. Kurulum adımları (sunucu eylemleri): kimlik çözümü, görseller, devam ettirme; velocity yolu kurucudan çıkar.
4. Sihirbaz ekranı: yeni adımlar, bölüm editörü, canlı önizleme, bölüm bazlı yeniden yazdırma, Hızlı Demo (şablon + gerçek kimlik, AI yok).

## Korunanlar

Merchant zorunlu işletme kimliği + riskli iddia taraması; kargo/iade vaatleri yalnız ayarlardan; mevcut "Mağazayı sıfırla" (Pivomart düzen
ve menülerini de temizler); WooCommerce/PivoXML kanca öncelikleri (`pivoxml-entegrasyon.md` §3); alt temaya dokunulmaz.

## Test

Panel saf modülleri vitest; tema `tests/unit` (pm_apply_package doğrulama/çözümleme, SEO çıktı); uçtan uca Pivomart yerel Docker sitesi.
