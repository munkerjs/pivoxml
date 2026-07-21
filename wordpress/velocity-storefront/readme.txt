=== Velocity Storefront ===
Contributors: velocity
Tags: woocommerce, elementor, order-status, shipping-tracking, rest-api
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
WC requires at least: 7.0
Stable tag: 0.25.0
License: GPLv2 or later

Velocity SaaS companion eklentisi — niş WooCommerce mağazalarını uzaktan yönetir.

== Description ==

Velocity Storefront, Velocity SaaS'in bir WooCommerce sitesini uçtan uca uzaktan
yönetmesini sağlayan companion eklentidir. Faz 0 kapsamı:

* **Elementor REST meta kaydı** — `_elementor_data` vb. korumalı meta'yı REST'e açar; SaaS
  app-password ile tam tasarımlı Elementor sayfaları üretebilir.
* **Özel sipariş statüleri** — "Üretimde", "Kargoya Verildi" (kargo takip alanlı) + SaaS'ten
  eklenebilen özel statüler. HPOS uyumlu.
* **Kargo takip** — takip no / firma / URL; admin sipariş ekranında girilir veya REST'ten yazılır;
  müşteri sipariş detayında + e-postada görür.
* **REST API (velocity/v1)** — /status, /order-statuses, /orders/{id}/shipment.

Yakında: Türk checkout (TC/vergi, İl/İlçe/Mahalle, sözleşme, kargo SMS), dönüşüm widget'ları
(adet-paketi, hediye, min adet), tam AI site kurulum yapılandırması.

== Changelog ==

= 0.25.0 =
* Katalog ayarlari: duzen orani (3-9 varsayilan veya 4-8) + urun kartinda adet +/- inputu (card_qty) — panel + AI kurucu.

= 0.24.1 =
* Dogrulama turu duzeltmeleri: Merchant paneli ayarlari artik feed-e baglaniyor (vst_settings.merchant_* okunur); Kategoriler menusu ogesi term yoksa OLUSTURUR + bos menu konuma ATANMAZ (mega-menu bos kalmaz); AggregateOffer fiyat araligi TUM varyasyonlardan (ilk 25 degil); ust serit yedegi yalniz yayinlanmis sayfaya link; WooCommerce yokken "Cikis Yap" calisir. Urunler artik kategori ADINDAN Woo-da cozulup atanir (Uncategorized kalmaz).

= 0.24.0 =
* Google Merchant Center XML akisi (VST_Merchant): public token-lu uc, GMC sartnamesine uygun alanlar, varyasyon basina item + item_group_id; sayfali dolasim (buyuk katalogda bellek dostu).
* Urun JSON-LD (VST_Schema): veriyi Merchant ile AYNI kaynaktan alir (feed <-> sayfa uyusmazligi = GMC askiya alma sebebi #1). WooCommerce'in kendi urun semasi bosaltilir → cift sema yok.
* Siparis Takip sayfasi: [velocity_order_tracking] — WooCommerce'in kendi dogrulamasi + GERCEK siparis durumuna bagli zaman cizelgesi + kargo takip butonu.
* Yonetim paneli yeniden tasarlandi: durum kartlari + sekmeler (Genel/Gorunum/Icerik/Merchant/Kurulum). Yeni ayarlar: katalog sutun sayilari (masaustu/tablet/mobil), hizmet kartlari, prosedur sekmeleri (kargo/iade/toplu alim), Merchant ayarlari.
* /menu artik taksonomi ogesi (urun kategorisi) ve alt-oge kabul ediyor → Kategoriler mega-menusu WP menusu olarak kurulur.

= 0.23.0 =
* SITE DILI: /store-setup artik `language` (WP locale) kabul eder — cekirdek dil paketini indirir, WPLANG yazar, ardindan eklenti/tema (WooCommerce dahil) ceviri paketlerini gunceller. Boylece "Add to cart/in stock" yerine secilen dil cikar. WooCommerce varsayilan "Uncategorized" kategorisi TR kurulumda "Genel" olarak yeniden adlandirilir (slug korunur).
* force_ajax_add yonetimde ve Velocity temasi aktifken zorlamiyor.

= 0.22.1 =
* Dogrulama turu duzeltmeleri: (1) tema kurtarma nobetcisinin yedek-tema dali OLU koddu (WP_DEFAULT_THEME setup_theme aninda tanimli degil) — kurtarilamayan takas kalici bos sayfa birakirdi; artik WP_Theme::get_core_default_theme + kurulu herhangi bir tema, kurtarilamazsa niyet kaydi SILINMEZ (sonraki istek yeniden dener). (2) storefront.js varyasyonlu/gruplu urunu AJAX-a ceviriyordu → urun sepete girmiyordu (temada duzeltilmisti, eklentide unutulmustu). (3) force_ajax_add artik yonetimde ve tema aktifken zorlamiyor. (4) Admin: basarisiz kurulumda sayfa yenilenince yesil "tamamlandi" bildirimi cikiyordu. (5) Kapali sepet cekmecesi Tab ile odaklanabiliyordu.

= 0.22.0 =
* KRITIK: sagdan sepet kapandiktan sonra perde katmani tum tiklamalari yutuyordu (site kullanilamaz hale geliyordu) — gorunurluk artik yalniz body sinifiyla yonetiliyor. Mega-menude alt kategoriler panelin tepesine yapisiyordu.
* Tema guncelleme yolu YENIDEN YAZILDI: Theme_Upgrader::install() clear_destination argumanini okumadigi icin ilk kurulumdan sonra HICBIR guncelleme uygulanmiyordu (folder_exists). Artik indir → dogrula → iki rename ile takas; hata aninda geri alinir, surec olurse setup_theme nobetcisi siteyi kurtarir (beyaz ekran yok).
* /provision artik gercek sonucu doner (ok/errors): tema veya eklenti kurulumu patlarsa SaaS adimi ARTIK yesil gostermiyor. Admin "Stack Kur" da hatalari listeliyor; durum kutusu aktif temayi dogru raporluyor.

= 0.21.0 =
* /provision artik TEMAYI ZIP URL-inden kurar (theme_zip + theme_version): Velocity temasi .org-da olmadigi icin SaaS kendi kopyasini servis eder. Surum duyarli + idempotent (kurulu surum >= ise indirmez), guncellemede dizini tazeler; kurulum basarisizsa aktif tema DEGISMEZ. GET /provision velocity_theme durumunu dondurur.

= 0.20.0 =
* Velocity TEMASI ile uyum: tema aktifken eklenti kendi header/footer/sagdan-sepetini render ETMEZ (cift chrome onlenir); tema pasifse eklenti kendi chrome'una geri doner. Kontrol calisma aninda (option mutasyonu yok).

= 0.19.0 =
* WooCommerce cila (WoodMart tarzi): tekil urun sayfasi (galeri+ozet kart, buyuk fiyat, stok rozeti, adet+sepete-ekle, sekmeler), katalog urun kartlari, buton stilleri. box-sizing.

= 0.18.0 =
* Ozel Velocity FOOTER (WoodMart tarzi): Populer Urunler / Kategoriler / Hizli Erisim / Sozlesmeler / Iletisim Bilgileri sutunlari + alt bar (telif + logo + odeme rozetleri). Header fallback menusu zenginlesti (Cok Satanlar/Yeni/Firsat). /store-setup footer+header config kabul eder; /reset katalog+yeni yasal sayfalari da temizler. box-sizing + tema footer gizleme.

= 0.17.0 =
* Ozel Velocity header (WoodMart tarzi): logo + genis arama (standart urun aramasi; pivosearch kendi eklentisiyle baglanir) + hesap/favori/sepet ikonlari + turuncu "Tum Kategoriler" mega-menu + birincil menu. Tema header'i CSS ile gizlenir. Sagdan acilan sepet (side-cart offcanvas): AJAX sepete-ekle sonrasi kayarak acilir, fragment ile sayac+icerik tazelenir.

= 0.16.0 =
* Fix: /page artik page_template=default ile kaydeder (onceki kurulumdan kalan Elementor sablonu "Invalid page template" 500 hatasi vermez); sablon yalniz KAYITLIysa uygulanir. Yeni /reset ucu: kurucunun olusturdugu sayfalari + menuleri siler (temiz kurulum).

= 0.15.0 =
* Sihirbaz incelemesi fix: /menu artık tema o konumu kaydetmiyorsa ATAMA yapmaz (footer menüsünün header menüsünü ezmesi engellendi); /store-setup coming_soon parametresini onurlandırır (sihirbaz "Çok Yakında" tercihi).

= 0.14.0 =
* /store-setup artık site logosu (custom_logo theme-mod), para birimi, KDV-dahil ve kargo değerlerini SaaS sihirbazından alır. /page hero görselini (background_image + perde) Elementor'a yazar. Footer menü (Astra footer_menu konumu) desteği.

= 0.13.0 =
* Mağaza Kurucu iyileştirmeleri: /page `hide_title` (Astra sayfa başlığını gizler → Elementor ana sayfada çift-H1 olmaz); /store-setup WooCommerce "Çok Yakında" modunu kapatır (woocommerce_coming_soon=no → ürünler görünür). SaaS tarafı: buton/başlık renkleri arka plana göre otomatik kontrast (görünmez buton düzeltmesi); yasal sayfa içeriğinden başlık-tekrarı kaldırıldı.

= 0.12.0 =
* Mağaza Kurucu REST uçları (VST_Builder): POST /page (slug ile idempotent sayfa upsert + Elementor _elementor_data + ana-sayfa/şablon/WC-sayfa atama), POST /menu (birincil menü oluştur/ata), POST /store-setup (TR para/vergi/kargo + WC sayfa atama). AI Niş Mağaza Kurucu bu uçlarla siteyi uçtan uca kurar.
* Güvenlik/sağlamlaştırma: _elementor_data REST yazımı artık unfiltered_html ister (Shop Manager/Author stored-XSS engellendi); kargo yöntemi güncellemesi artık uygulanıyor (yalnız-ekle değil); ProElements kurulumu idempotent; adet-paketi sepette adet kilidi + sunucu-tarafı fiyat clamp; ensure_classic_pages özel içeriği korur; /shipment WC yokken 409; statü çakışma guard'ı çekirdek WC statülerini de kapsar.

= 0.11.0 =
* Adet-paketi: Türkçe karakter düzeltmesi (JSON_UNESCAPED_UNICODE); paket varken adet (+/-) alanı gizlenir (müşteri paketi bozamaz); min adet = step (Adet Artış Miktarı katları). SaaS orderIncrement'i min_qty olarak push eder.

= 0.10.0 =
* Marka kiti: SaaS'ten gelen palet (accent/primary/bg/text) ön yüzde CSS değişkenine yayılır (--vst-accent vb.); /settings brand_kit kabul eder.

= 0.9.0 =
* /status ucu public yapıldı: SaaS eklentiyi her kimlik yönteminde (ck/cs dahil) tespit edebilir. Yalnız yetenek/sürüm döner.

= 0.8.0 =
* Klasik şablonları zorla (varsayılan açık): blok ürün/kategori/sepet/checkout şablonlarını klasiğe çevirir → adet-paketi widget'ı + Türk checkout varsayılan sayfalarda da çalışır. Provision'da sepet/checkout sayfaları klasik shortcode olur. Setting: force_classic (REST + admin toggle).

= 0.7.0 =
* Cache temizleme: SaaS bir config push edince (paket/ayar/provision) LiteSpeed + yaygın cache eklentileri otomatik purge; velocity/v1/purge REST ucu.

= 0.6.0 =
* Site-genel ayarlar (SaaS source-of-truth): velocity/v1/settings REST — minimum sipariş adedi + minimum sepet tutarı, SaaS'ten site-bağımsız beslenir. Min adet per-ürün override > global. Admin panelde de düzenlenebilir.

= 0.5.0 =
* Dönüşüm widget'ı: adet-paketi teklifi (kademeli fiyat + eski fiyat + rozet + hediye ürün) ürün detayında; seçilen kademe sepete adet+paket fiyatıyla eklenir, hediye 0₺. Minimum sepet adedi. Ürün ekranı metabox + REST (/products/{id}/bundle).

= 0.4.0 =
* Türk checkout (Hezarfen yerine): fatura tipi (bireysel/kurumsal), TC Kimlik No (algoritma doğrulamalı) / Vergi Dairesi+No, İl+İlçe (bağımlı dropdown, 81 il/973 ilçe) + Mahalle, Ön Bilgilendirme + Mesafeli Satış Sözleşmesi onayları; admin + müşteri gösterimi.

= 0.3.1 =
* Düzeltme: admin paneli + REST manage_options yetkisine geçti (boş sitede — WooCommerce yokken — menü görünmüyordu).

= 0.3.0 =
* Admin paneli (WP menü "Velocity"): mağaza adres/para birimi/vergi/kargo ayarları + Türkiye varsayılanları + Stack Kur butonu.
* ProElements otomatik URL çözümü (proelements.org'dan güncel pro-elements.zip; fallback v4.1.0).

= 0.2.1 =
* Provisioning'e WooCommerce eklendi (boş sitelerde temel gereksinim).

= 0.2.0 =
* Provisioning: gerekli eklenti/tema stack'ini (Elementor, SeoPress, Classic Editor, Astra + ProElements ZIP) otomatik kurma/etkinleştirme (velocity/v1/provision).

= 0.1.0 =
* İlk sürüm: Elementor REST meta kaydı, özel sipariş statüleri + kargo takip, velocity/v1 REST.
