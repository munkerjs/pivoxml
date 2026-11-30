=== Velocity Storefront ===
Contributors: velocity
Tags: woocommerce, elementor, order-status, shipping-tracking, rest-api
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
WC requires at least: 7.0
Stable tag: 0.77.0
License: GPLv2 or later

Velocity SaaS companion eklentisi — niş WooCommerce mağazalarını panelden uzaktan kurar ve yönetir.

== Description ==

Velocity Storefront, PivoXML (Velocity) panelinin bir WooCommerce sitesini uçtan uca yönetmesini sağlar:

* **Mağaza kurulumu** — tema/eklenti kurulumu, mağaza ayarları, Elementor sayfaları, menüler, marka kiti (renk + font).
* **Türk checkout** — bireysel/kurumsal fatura, TCKN/VKN, il/ilçe, sözleşme onayları, sipariş takip.
* **Dönüşüm araçları** — adet paketi (Çok Al Az Öde), ücretsiz kargo, fiyat sorunuz, WhatsApp, yetkili satıcı, AI'ya sor.
* **Kargo** — özel sipariş statüleri, kargo takip, firma bazlı takip bağlantıları.
* **Elementor widget'ları** — ürün vitrini, slider, banner, kategori, sekmeler ve daha fazlası ("Velocity" kategorisi).
* **İletişim formu** — [velocity_contact_form]; e-postayı site gönderir (SMTP modülüyle), spam korumalı.
* **REST API (velocity/v1)** — panelin kullandığı tüm uçlar (yalnız yönetici / App Password).

== Changelog ==

= 0.77.0 =
* Ürün kişiselleştirme: PivoXML kartındaki alanlar (isim/not, seçim, renk, onay kutusu, görsel ve dosya yükleme) ürün sayfasında "Sepete ekle"nin üstünde; ek ücret, sepet/sipariş gösterimi, güvenli yükleme.

= 0.76.0 =
* Yönlendirme: PivoXML'in tek varyasyonlu ürüne dönüştürdüğü eski renk ürünlerinin adresleri yeni ürüne 301 ile yönlenir (_vst_redirect_to).

= 0.75.0 =
* Müşteriler: /customers/activity — üye listesi (son aktiflik, sepet özeti); PivoXML Müşteriler süzgeçleri için.

= 0.74.0 =
* Üyelik formunda KVKK/Gizlilik onayı (Pivomart'ta tema zaten gösterir) + isteğe bağlı kampanya izni; ödeme sayfasında isteğe bağlı kampanya izni (Pazarlama Kişileri listesine yazılır).
* Kurumsal müşteri tipleri: PivoXML'den gelen tip/atamalarla giriş yapmış müşteriye seçili ürün/kategori/markada sepette % indirim, ürün sayfasında "Size özel" fiyat.
* Panel uçları: /customers/insight (son aktiflik, sepet, izin, adresler), /customers/consents, /customers/tiers.

= 0.73.2 =
* Ödeme sayfası il listesinde "Afyon" yerine "Afyonkarahisar" (il/ilçe listesiyle eşleşir).

= 0.73.1 =
* Ödeme: "Farklı adrese gönder" seçilmediğinde teslimat adresine il adı yazılıyor, ilçe boş kalıyordu (Pivomart ödeme sayfası). Teslimat ilçesi artık fatura ilçesinden yazılır.

= 0.73.0 =
* Pivomart ayar şeması alanın alt bölümünü (`group`) da panele geçirir (Pivomart ≥0.2.39): PivoXML'de kalabalık sekmeler alt bölümlere ayrılır.

= 0.72.0 =
* Pivomart bildirimleri PivoXML panelinden (Site > Bildirimler): GET /push (sayılar, ayarlar, son 50 bildirim), GET /push/subscribers (abone + Canlı Alışveriş oturumu: gezilen ürünler, sepet, sipariş; yalnız alışveriş analizine onay verenlerde), POST /push/send (herkes / cihaz / seçili aboneler / grup), PUT /push/settings (otomatik sepet hatırlatma, varsayılan kapalı; Canlı Alışveriş aç/kapa). Abonelik ↔ onaylı oturum bağı `pm_push_session` filtresiyle (Pivomart ≥0.2.37). /status: push_v1.

= 0.71.0 =
* PivoAffiliate teması (≥1.0.0, Pivomart'tan bağımsız affiliate inceleme teması) uzaktan yönetimi: GET /pivoaffiliate, PUT /pivoaffiliate/settings, POST /pivoaffiliate/apply (Mağaza Kurucu paketi), POST /pivoaffiliate/preview. /status: pivoaffiliate {installed, active, version, standalone, api}. /self-update theme_slug=pivoaffiliate kabul edilir. SEO meta arka ucu 'pivomart' PivoAffiliate'te de (`_pm_seo_*`).

= 0.70.0 =
* Ürün videoları: POST /videos/sideload {url, key, title} — PivoXML'e yüklenen MP4/WebM dosyasını arka planda (WP-Cron) medya kütüphanesine indirir; aynı anahtarla tekrar indirmez (ready/pending/error). /status: videos_v1. Ürün meta'sı `_pm_videos` (Pivomart ≥0.2.28 "Videoyu İzle").

= 0.69.2 =
* ZIP'ten tema kurulumu alt temaları (style.css `Template:`) tanır: index.php aranmaz, ana temanın kurulu olduğu doğrulanır (PivoAffiliate kurulumu "geçersiz tema: index.php yok" hatası).

= 0.69.1 =
* /store-setup: bacs {accounts:[{account_name, bank_name, iban, bic?}]} — Havale/EFT hesapları yazılır ve ödeme yöntemi açılır (geçersiz IBAN atlanır; boş liste mevcut hesaplara dokunmaz).

= 0.69.0 =
* Yeni (Mağaza Kurucu, Pivomart ≥0.2.24): POST /pivomart/apply — ayar + metin + düzen + menü + site kimliği + görselleri tek pakette, önce tamamı doğrulanır (hata → 422, hiçbir şey yazılmaz); GET /pivomart/presets — şablonlar, bileşen kataloğu, menü konumları; POST /pivomart/preview — bakım modundaki siteyi gösteren süreli bağlantı. /status: pivomart.builder.
* SEO meta ucu: SEO eklentisi yoksa ve tema Pivomart ise alanlar temanın dahili SEO anahtarlarına yazılır (arka uç 'pivomart').

= 0.68.2 =
* Ödeme: bireysel faturada TC Kimlik No artık zorunlu. 11111111111 (kimliksiz fatura) sağlama kontrolüne takılmadan kabul edilir.

= 0.68.1 =
* Kurumsal siparişlerde vergi bilgisi standart meta anahtarlarıyla da yazılır: _billing_taxoffice (Vergi Dairesi), _billing_taxnumber (Vergi No) — pazaryeri/e-fatura entegrasyonları (ör. Prapazar) bunları okur. Türkçe anahtarlar aynen kalır. Güncellemeden sonra ilk yönetici girişinde son 90 günün kurumsal siparişlerine de bir kez yazılır.

= 0.68.0 =
* Yeni: Sözleşmeler PDF — sipariş anında onaylanan Mesafeli Satış / Ön Bilgilendirme PDF olarak saklanır (dompdf 3.1.6, DejaVu Sans; eklentiyle gelir), sipariş e-postasına PDF eklenir; WP sipariş ekranında "Sözleşmeler" kutusu, Hesabım > Sipariş'te bağlantılar; REST GET /orders/<id>/contracts(+/<doc>) (PivoXML sipariş detayı).
* Yeni: POST /pivomart/migrate-pages — Woodmart/Elementor iç sayfalarını Pivomart'a taşıma (temanın pm_migrate_pages aracı; deneme raporu, seçili taşıma, önizleme). Sözleşme sayfalarını tema atlar. GET /pivomart artık `pages` (taşınmamış Elementor sayfası sayısı) + `migrate` bayrağı döner; Pivomart etkin ve taşınmamış sayfa varken WP yönetiminde uyarı gösterilir.
* Yeni: GET/POST /pivomart/plugins — sitedeki eklentileri Pivomart'a geçiş rolleriyle listeler (sayfa kurucu / Pivomart'ta var / ölçüm) ve pasifle/etkinleştir/sil yapar. WooCommerce + Velocity korumalı; Elementor/WoodMart Core/WPBakery/RevSlider, Pivomart etkin ve iç sayfalar taşınmadan kapatılamaz/silinemez.
* Yeni: GET/POST /pivomart/pages — Pivomart'a geçişte sayfa planı (tema etkin olmasa da): her yayındaki sayfa için tür (mağaza / sözleşme / Pivomart düzeni / taşınmış / vitrin / bilgi sayfası / düz) + öneri; seçilenler taslağa alınır, "dokunma" listesi (vst_pm_keep_pages) bekleyen sayısına ve uyarıya girmez. Pro Elements de sayfa kurucu sayılır.
* Yeni: Pivomart geçiş yedeği — POST /pivomart/snapshot (etkinleştirmeden önce: aktif tema, etkin eklentiler, widget yerleşimi, "dokunma" listesi + değişecek sayfaların durum/içerik/Elementor meta'ları; varsa üzerine yazılmaz), POST /pivomart/restore (hepsini geri yazar, eski temayı etkinleştirir; silinmiş eklentiler `missing`), DELETE /pivomart/snapshot. GET /pivomart ve /status'ta `snapshot`.
* Pivomart sözleşmesi §4: sepet sayfasında adet güncellemesi min-adet/katı kuralıyla doğrulanır (woocommerce_update_cart_validation, açık hata mesajı).

= 0.67.0 =
* Yeni: Pivomart teması uzaktan yönetim — GET /pivomart (durum + ayarlar + tema şeması), PUT /pivomart/settings (temanın kendi doğrulamasıyla), POST /pivomart/flush, GET/PUT /pivomart/layout/<slot>; /status'ta pivomart + theme_version.
* /self-update: theme_slug (velocity-theme | pivomart) + isteğe bağlı switch_theme.
* Hesabım > Adresler: il → ilçe bağlı seçim (ödeme sayfasıyla aynı), tek ülkede ülke gizli, kayıtta şehir = ilçe.
* Hız: Canlı Alışveriş dosyaları yalnız özellik açıkken, Growth dosyaları yalnız kampanya gösterilecek sayfada, ask-price.js yalnız varyasyonlu ürün sayfasında yüklenir.
* GTIN: WooCommerce iç meta anahtarı _global_unique_id artık get_meta ile okunmaz (WP_DEBUG uyarısı giderildi).

= 0.66.0 =
* Yeni: Theme Builder ürün sayfası + mağaza/kategori sayfası şablonları (template_include; atanmazsa temanın sayfası).
* Yeni Elementor widget'ları: Header Öğesi (logo/canlı arama/kategori menüsü/menü/ikonlar/mobil menü), Ürün Sayfası Öğesi (galeri, başlık, fiyat, sepete ekle, sekmeler, benzer ürünler, eklenti ekleri), Mağaza Sayfası Öğesi (ürün listesi, filtreler, başlık), Blog Yazıları.
* Mağaza filtreleri ayarı (AJAX gezinme + stok/indirim, fiyat, nitelik filtreleri; Görünüm sekmesi ve /store-setup shop_filters).

= 0.65.0 =
* Yeni: GET /health — mağaza sağlık kontrolü (tema, WooCommerce, Elementor, ana sayfa, HTTPS, kalıcı bağlantılar, sayfalar, WC sayfaları, ödeme, kargo, menü, SMTP).
* /page "guard": kurucunun yazdığı Elementor sayfası sitede ELLE düzenlendiyse onaysız ezilmez (409); panel onayla force eder.

= 0.64.0 =
* Google Merchant "yanlış beyan" uyumu: muadil ürünlerde Merchant feed'i ve JSON-LD üretici markasını (_vst_brand) kullanır; OEM markası / "HP;CANON" gibi geçersiz marka yazılmaz, OEM ile başlayan muadil başlık düzeltilir. Mağaza adı artık otomatik yedek marka değildir.
* Sözleşme sayfalarında {{değişken}} çıplak görünmez: satıcı bilgileri doldurulur, sipariş alanları "sipariş sırasında doldurulur" notuna döner.
* Yetkili Satıcı kartı yalnız yetki belgesi yüklü markada ve muadil olmayan üründe görünür; varsayılan metinde "orijinal / hızlı teslimat" vaadi kaldırıldı.
* Elementor widget'larında hazır sahte yorum, uydurma istatistik ve "koşulsuz iade / 7-24 / aynı gün kargo" gibi vaatler kaldırıldı.
* Teslim süresi ifadesi tek modelde: "En geç X iş günü içinde kargoya verilir". Footer'da uydurma çalışma saati gösterilmez.

= 0.63.0 =
* Mağaza sıfırlama artık sayfaları kalıcı silmez, çöpe taşır (geri alınabilir); yalnız kurucunun oluşturduğu sayfaları hedefler.
* Uzaktan güncelleme: indirilen ZIP'ler SHA-256 ile doğrulanır; ProElements yalnız resmi GitHub sürümünden kurulur.
* Marka kiti fontları (başlık/gövde) tüm siteye uygulanır (Velocity teması).
* Ürün vitrini: "En beğenilenler" ve "Kategoriden" kaynakları (kısa kod + Elementor widget'ı).
* Theme Builder: atanan header/footer şablonlarının Elementor stili sayfa başında yüklenir (stilsiz görünme biter).
* Yeni: [velocity_contact_form] iletişim formu + /contact ucu (tuzak alanı, süre ve IP sınırı ile spam koruması).
* Header ayarı: ürün karşılaştırma aç/kapa (show_compare).

= 0.62.5 =
* WoodMart yuvarlak (round-sm) ürün etiketleri: 12px köşe, 5px iç boşluk, kalın yazı.

= 0.62.4 =
* WoodMart ürün etiketlerine (görselin üstü: Yeni/İndirim…) yeşil "Ücretsiz Kargo" etiketi eklendi (liste + ürün sayfası; şekil diğer etiketlerle aynı).

= 0.62.3 =
* Tahmini teslimat satırı ([velocity_teslimat] ve otomatik satır) ücretsiz kargolu üründe "Ücretsiz Kargo" etiketini de gösterir (rozet zaten basıldıysa tekrarlamaz; Elementor şablonlarında da çalışır).

= 0.62.2 =
* Sepet hash'ine ücretsiz kargo durumu + eklenti sürümü katıldı: tarayıcıda önbelleklenmiş yan sepet/çubuk ("X TL kaldı") sayfa yenilenince geri gelmez.

= 0.62.1 =
* Ücretsiz kargolu ürün sepetteyse tema "ücretsiz kargoya X TL kaldı" çubukları (WoodMart, Velocity teması) "kazanıldı" (%100) gösterir.

= 0.62.0 =
* Ürün bazlı Ücretsiz Kargo: pivoxml kartında açılan ürün (`_vst_free_shipping`) sepette varsa siparişin kargo ücreti 0 olur; kargo yöntemleri silinmez, ücretleri sıfırlanır (Hezarfen vb. ile uyumlu). Ürün sayfasında "Ücretsiz Kargo" rozeti; Google/Akakçe feedinde kargo 0.
* Modüller: checkout alanları, sözleşmeler, adet paketi, min. sipariş, Excel teklifleri, canlı alışveriş, sipariş durumları, SMTP, şablon, şema, önbellek, ürün kutuları ve marka CSS'i ayrı ayrı açılıp kapatılabilir (pivoxml > Site > Ayarlar > Eklenti Modülleri). Yeni kurulumda (Velocity teması yoksa) checkout'a dokunan modüller kapalı başlar; mevcut kurulumlar değişmez.

= 0.61.0 =
* WP Yönetim > Velocity > Kargo Firmaları: kargo takip-URL şablonları sitede düzenlenebilir, yeni firma eklenebilir; yerel şablon panelden gelenin önüne geçer. Takip linki gösterimde güncel şablondan üretilir (eski siparişler de düzelir); isteğe bağlı kayıtlı linkleri toplu yeniden yazma.

= 0.60.0 =
* Checkout fatura ve teslimat ilçeleri standart WooCommerce city alanlarına yazılır; sipariş yönetim ekranında il seçimine bağlı ilçe listeleri açılır.
* Kaynak aktarımı kullanıcı onayıyla yapılır; eski ürünün kaynağı aynı işlemde boşta başka bir feed kaynağıyla değiştirilir.

= 0.59.0 =
* Onaylı pazarlama kampanyaları: güvenli banner, ürün vitrini ve popup; rapor API, kupon/stok geçerliliği ve gösterim/tıklama ölçümü.
* Pazarlama kişileri: açık izinli bülten kayıtları, izin geri çekme ve yönetici dışa aktarımı.

= 0.49.6 =
* Sozlesme modallari: yasal sayfa duz post_content-ten okunur (the_content Elementor ele gecirmesi atlanir) + apply_elementor duz-icerik yeniden basiminda bayat Elementor meta-sini TEMIZLER â {{degisken}}-li sozlesme sablonu dogru render olur.
* Teslimat adresi ("Farkli adrese gonderilsin mi?") artik fatura adresiyle AYNI: Il/Ilce (bagimli dropdown) + Acik Adres, ayni sira, fatura tipi + TC olmadan. shipping_ilce dogrulama + siparis meta kaydi.

= 0.49.5 =
* Logo/favicon: store-setup artik 0/gecersiz id gelince custom_logo + site_icon KALDIRIR (panelden "Kaldir" siteye yansir). Logo yoksa header magaza adini gosterir.

= 0.27.0 =
* Urun carousel vitrini: [velocity_carousel] shortcode (title/source/ids/limit/columns) — yatay kayan urun slideri, masaustu 6/tablet 3/mobil 2. Ana sayfa vitrinleri Elementor-da carousel olarak basilir (duzenlenebilir).

= 0.26.0 =
* Ödeme rozetleri yönetilebilir (vst_settings.payment_badges): PayTR/İyzico/Visa/Mastercard/Troy/AMEX/PayPal/Stripe — panel "Görü}" sekmesinden aç/kapa + özel görsel. Favicon: /store-setup favicon_media_id → site_icon.

= 0.25.0 =
* Katalog ayarlari: duzen orani (3-9 varsayilan veya 4-8) + urun kartinda adet +/- inputu (card_qty) â panel + AI kurucu.

= 0.24.1 =
* Dogrulama turu duzeltmeleri: Merchant paneli ayarlari artik feed-e baglaniyor (vst_settings.merchant_* okunur); Kategoriler menusu ogesi term yoksa OLUSTURUR + bos menu konuma ATANMAZ (mega-menu bos kalmaz); AggregateOffer fiyat araligi TUM varyasyonlardan (ilk 25 degil); ust serit yedegi yalniz yayinlanmis sayfaya link; WooCommerce yokken "Cikis Yap" calisir. Urunler artik kategori ADINDAN Woo-da cozulup atanir (Uncategorized kalmaz).

= 0.24.0 =
* Google Merchant Center XML akisi (VST_Merchant): public token-lu uc, GMC sartnamesine uygun alanlar, varyasyon basina item + item_group_id; sayfali dolasim (buyuk katalogda bellek dostu).
* Urun JSON-LD (VST_Schema): veriyi Merchant ile AYNI kaynaktan alir (feed <-> sayfa uyusmazligi = GMC askiya alma sebebi #1). WooCommerce'in kendi urun semasi bosaltilir â cift sema yok.
* Siparis Takip sayfasi: [velocity_order_tracking] â WooCommerce'in kendi dogrulamasi + GERCEK siparis durumuna bagli zaman cizelgesi + kargo takip butonu.
* Yonetim paneli yeniden tasarlandi: durum kartlari + sekmeler (Genel/Gorunum/Icerik/Merchant/Kurulum). Yeni ayarlar: katalog sutun sayilari (masaustu/tablet/mobil), hizmet kartlari, prosedur sekmeleri (kargo/iade/toplu alim), Merchant ayarlari.
* /menu artik taksonomi ogesi (urun kategorisi) ve alt-oge kabul ediyor â Kategoriler mega-menusu WP menusu olarak kurulur.

= 0.23.0 =
* SITE DILI: /store-setup artik `language` (WP locale) kabul eder â cekirdek dil paketini indirir, WPLANG yazar, ardindan eklenti/tema (WooCommerce dahil) ceviri paketlerini gunceller. Boylece "Add to cart/in stock" yerine secilen dil cikar. WooCommerce varsayilan "Uncategorized" kategorisi TR kurulumda "Genel" olarak yeniden adlandirilir (slug korunur).
* force_ajax_add yonetimde ve Velocity temasi aktifken zorlamiyor.

= 0.22.1 =
* Dogrulama turu duzeltmeleri: (1) tema kurtarma nobetcisinin yedek-tema dali OLU koddu (WP_DEFAULT_THEME setup_theme aninda tanimli degil) â kurtarilamayan takas kalici bos sayfa birakirdi; artik WP_Theme::get_core_default_theme + kurulu herhangi bir tema, kurtarilamazsa niyet kaydi SILINMEZ (sonraki istek yeniden dener). (2) storefront.js varyasyonlu/gruplu urunu AJAX-a ceviriyordu â urun sepete girmiyordu (temada duzeltilmisti, eklentide unutulmustu). (3) force_ajax_add artik yonetimde ve tema aktifken zorlamiyor. (4) Admin: basarisiz kurulumda sayfa yenilenince yesil "tamamlandi" bildirimi cikiyordu. (5) Kapali sepet cekmecesi Tab ile odaklanabiliyordu.

= 0.22.0 =
* KRITIK: sagdan sepet kapandiktan sonra perde katmani tum tiklamalari yutuyordu (site kullanilamaz hale geliyordu) â gorunurluk artik yalniz body sinifiyla yonetiliyor. Mega-menude alt kategoriler panelin tepesine yapisiyordu.
* Tema guncelleme yolu YENIDEN YAZILDI: Theme_Upgrader::install() clear_destination argumanini okumadigi icin ilk kurulumdan sonra HICBIR guncelleme uygulanmiyordu (folder_exists). Artik indir â dogrula â iki rename ile takas; hata aninda geri alinir, surec olurse setup_theme nobetcisi siteyi kurtarir (beyaz ekran yok).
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
* Sihirbaz incelemesi fix: /menu artÄ±k tema o konumu kaydetmiyorsa ATAMA yapmaz (footer menÃ¼sÃ¼nÃ¼n header menÃ¼sÃ¼nÃ¼ ezmesi engellendi); /store-setup coming_soon parametresini onurlandÄ±rÄ±r (sihirbaz "Ãok YakÄ±nda" tercihi).

= 0.14.0 =
* /store-setup artÄ±k site logosu (custom_logo theme-mod), para birimi, KDV-dahil ve kargo deÄerlerini SaaS sihirbazÄ±ndan alÄ±r. /page hero gÃ¶rselini (background_image + perde) Elementor'a yazar. Footer menÃ¼ (Astra footer_menu konumu) desteÄi.

= 0.13.0 =
* MaÄaza Kurucu iyileÅtirmeleri: /page `hide_title` (Astra sayfa baÅlÄ±ÄÄ±nÄ± gizler â Elementor ana sayfada Ã§ift-H1 olmaz); /store-setup WooCommerce "Ãok YakÄ±nda" modunu kapatÄ±r (woocommerce_coming_soon=no â Ã¼rÃ¼nler gÃ¶rÃ¼nÃ¼r). SaaS tarafÄ±: buton/baÅlÄ±k renkleri arka plana gÃ¶re otomatik kontrast (gÃ¶rÃ¼nmez buton dÃ¼zeltmesi); yasal sayfa iÃ§eriÄinden baÅlÄ±k-tekrarÄ± kaldÄ±rÄ±ldÄ±.

= 0.12.0 =
* MaÄaza Kurucu REST uÃ§larÄ± (VST_Builder): POST /page (slug ile idempotent sayfa upsert + Elementor _elementor_data + ana-sayfa/Åablon/WC-sayfa atama), POST /menu (birincil menÃ¼ oluÅtur/ata), POST /store-setup (TR para/vergi/kargo + WC sayfa atama). AI NiÅ MaÄaza Kurucu bu uÃ§larla siteyi uÃ§tan uca kurar.
* GÃ¼venlik/saÄlamlaÅtÄ±rma: _elementor_data REST yazÄ±mÄ± artÄ±k unfiltered_html ister (Shop Manager/Author stored-XSS engellendi); kargo yÃ¶ntemi gÃ¼ncellemesi artÄ±k uygulanÄ±yor (yalnÄ±z-ekle deÄil); ProElements kurulumu idempotent; adet-paketi sepette adet kilidi + sunucu-tarafÄ± fiyat clamp; ensure_classic_pages Ã¶zel iÃ§eriÄi korur; /shipment WC yokken 409; statÃ¼ Ã§akÄ±Åma guard'Ä± Ã§ekirdek WC statÃ¼lerini de kapsar.

= 0.11.0 =
* Adet-paketi: TÃ¼rkÃ§e karakter dÃ¼zeltmesi (JSON_UNESCAPED_UNICODE); paket varken adet (+/-) alanÄ± gizlenir (mÃ¼Återi paketi bozamaz); min adet = step (Adet ArtÄ±Å MiktarÄ± katlarÄ±). SaaS orderIncrement'i min_qty olarak push eder.

= 0.10.0 =
* Marka kiti: SaaS'ten gelen palet (accent/primary/bg/text) Ã¶n yÃ¼zde CSS deÄiÅkenine yayÄ±lÄ±r (--vst-accent vb.); /settings brand_kit kabul eder.

= 0.9.0 =
* /status ucu public yapÄ±ldÄ±: SaaS eklentiyi her kimlik yÃ¶nteminde (ck/cs dahil) tespit edebilir. YalnÄ±z yetenek/sÃ¼rÃ¼m dÃ¶ner.

= 0.8.0 =
* Klasik ÅablonlarÄ± zorla (varsayÄ±lan aÃ§Ä±k): blok Ã¼rÃ¼n/kategori/sepet/checkout ÅablonlarÄ±nÄ± klasiÄe Ã§evirir â adet-paketi widget'Ä± + TÃ¼rk checkout varsayÄ±lan sayfalarda da Ã§alÄ±ÅÄ±r. Provision'da sepet/checkout sayfalarÄ± klasik shortcode olur. Setting: force_classic (REST + admin toggle).

= 0.7.0 =
* Cache temizleme: SaaS bir config push edince (paket/ayar/provision) LiteSpeed + yaygÄ±n cache eklentileri otomatik purge; velocity/v1/purge REST ucu.

= 0.6.0 =
* Site-genel ayarlar (SaaS source-of-truth): velocity/v1/settings REST â minimum sipariÅ adedi + minimum sepet tutarÄ±, SaaS'ten site-baÄÄ±msÄ±z beslenir. Min adet per-Ã¼rÃ¼n override > global. Admin panelde de dÃ¼zenlenebilir.

= 0.5.0 =
* DÃ¶nÃ¼ÅÃ¼m widget'Ä±: adet-paketi teklifi (kademeli fiyat + eski fiyat + rozet + hediye Ã¼rÃ¼n) Ã¼rÃ¼n detayÄ±nda; seÃ§ilen kademe sepete adet+paket fiyatÄ±yla eklenir, hediye 0âº. Minimum sepet adedi. ÃrÃ¼n ekranÄ± metabox + REST (/products/{id}/bundle).

= 0.4.0 =
* TÃ¼rk checkout (Hezarfen yerine): fatura tipi (bireysel/kurumsal), TC Kimlik No (algoritma doÄrulamalÄ±) / Vergi Dairesi+No, Ä°l+Ä°lÃ§e (baÄÄ±mlÄ± dropdown, 81 il/973 ilÃ§e) + Mahalle, Ãn Bilgilendirme + Mesafeli SatÄ±Å SÃ¶zleÅmesi onaylarÄ±; admin + mÃ¼Återi gÃ¶sterimi.

= 0.3.1 =
* DÃ¼zeltme: admin paneli + REST manage_options yetkisine geÃ§ti (boÅ sitede â WooCommerce yokken â menÃ¼ gÃ¶rÃ¼nmÃ¼yordu).

= 0.3.0 =
* Admin paneli (WP menÃ¼ "Velocity"): maÄaza adres/para birimi/vergi/kargo ayarlarÄ± + TÃ¼rkiye varsayÄ±lanlarÄ± + Stack Kur butonu.
* ProElements otomatik URL Ã§Ã¶zÃ¼mÃ¼ (proelements.org'dan gÃ¼ncel pro-elements.zip; fallback v4.1.0).

= 0.2.1 =
* Provisioning'e WooCommerce eklendi (boÅ sitelerde temel gereksinim).

= 0.2.0 =
* Provisioning: gerekli eklenti/tema stack'ini (Elementor, SeoPress, Classic Editor, Astra + ProElements ZIP) otomatik kurma/etkinleÅtirme (velocity/v1/provision).

= 0.1.0 =
* Ä°lk sÃ¼rÃ¼m: Elementor REST meta kaydÄ±, Ã¶zel sipariÅ statÃ¼leri + kargo takip, velocity/v1 REST.
