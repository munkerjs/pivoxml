# Velocity Storefront 0.58.0 — Canlı alışveriş

## Kurulum ve kullanım
1. `velocity-storefront-0.58.0.zip` dosyasını WordPress → Eklentiler → Yeni eklenti ekle → Eklenti yükle üzerinden mevcut sürümün üzerine yükleyin.
2. Velocity → Analiz → Takip ve gizlilik ayarları: canlı takibi açın. Başlangıçta kapalıdır. Ziyaretçi izni varsayılan açıktır.
3. Misafir tarayıcıda ürün sayfasını açıp izin verin ve sepete ürün ekleyin. Yönetici/mağaza yöneticisi mağaza ziyaretleri de izlenir ve Yönetici etiketiyle gösterilir.
4. Velocity → Sepetler → İncele: mevcut WooCommerce kupon kodu, başlık, mesaj ve geçerlilik süresini girin. Önizlemeyi kontrol edip teklifi gönderin.
5. Popup sadece ilgili oturuma gelir. Müşteri uygulama düğmesine basınca standart WooCommerce kupon kontrolleri çalışır. Kupon geçerliliği, minimum tutar, ürün kapsamı ve kullanım limitleri aşılmaz. Bekleyen teklif geri çekilebilir.

## Ekranlar
- Analiz: aktif ve geçmiş oturumlar; üye adı veya anonim oturum kodu, sayfa, cihaz, başlangıç/son görülme, sepet. Arama, durum filtresi, sıralama, 25 kayıt/sayfa.
- Sepetler: aktif, bekleyen, terk edilmiş, sipariş oluşmuş; ürün/SKU/adet/tutar/kupon, zaman çizelgesi ve teklif geçmişi.
- Çevrimiçi: son120sn sinyal. Terk edilmiş: 30dk hareketsiz, sipariş oluşmamış dolu sepet. Sekme görünürken ziyaretçi20sn, yönetici15sn yenilenir. Yönetici ayrıntı penceresi düzenleme sırasında yenilenmez.
- Klasik/Block checkout sipariş bağlantısı desteklenir. “Sipariş oluştu” ödeme alındı demek değildir. Nihai toplam Woo siparişindendir. Yeni alışveriş ayrı kayıt açar.
- Mevcut kuponlar paylaşılabilir Woo kuponlarıdır; hızlı oluşturma site genelinde geçerli Woo kuponu oluşturur. Sadece popup oturuma özeldir.

## Popup tasarımları
Altı hazır şablon: Sade, Büyük indirim, Kutlama, İki sütun, Gece ve Bilet. Özel tasarımda yerleşim, renkler, yazı karakteri, köşe yuvarlaklığı, görsel (medya kütüphanesi veya adres), üst etiket, alt açıklama ve buton metinleri canlı önizlemeyle değiştirilebilir. Takip ayarlarında varsayılan tasarım kaydedilir; teklif gönderirken farklı tasarım seçilebilir. Gönderilen teklif tasarımın o anki kopyasını saklar. İndirim vurgusu gerçek Woo kuponundan alınır; genel tasarım örneğindeki %20 açıkça demo olarak işaretlidir. Ham HTML/JS/CSS kabul edilmez.

## Veri ve izin
Veriler sitenin kendi `vst_live_sessions`, `vst_live_events`, `vst_live_offers` tablolarında tutulur; SaaS'e aktarılmaz. IP, telefon, adres veya e-posta bu tablolara yazılmaz. URL sorgu/fragment ve ödeme anahtarları atılır; başlıklar istemciden kabul edilmez. Ürün/sepet verileri Woo'dan okunur. Kullanıcının giriş yaptığı hesap ve sipariş kimliği ilişkilendirilir.

`vst_live_session`: rastgele HttpOnly, SameSite=Lax, HTTPS'te Secure, 1gün. DB kimliği HMAC'tır. `vst_live_permission`: izin durumunu sunucu hook'larıyla paylaşan, okunabilir tercih cookie'si. CMP adaptörleri Complianz statistics ve CookieYes analytics; özel entegrasyon `window.dispatchEvent(new CustomEvent('vst:analytics-consent',{detail:{granted:true}}))` / false. Bilinmeyen CMP'de kendi açık izin kutusu gösterilir. Bilinen CMP reddi yerel izinle aşılamaz. Özel CMP sunucuda reddi derhal yansıtmak için `vst_live_permission=no` cookie'sini path=/ ile yazmalıdır.

İzin kaldırmada devam eden istekler bittikten sonra kayıtlar silinir; bağlantı hatasında temizlik sonraki denemede sürer ve yeni takip başlamaz. WordPress kişisel veri dışa aktarma/silme araçları kayıtlı kullanıcıyı ve e-postayla eşleşen yakın tarihli Woo siparişlerini destekler; siparişe dönüşmemiş anonim oturum kendi tarayıcısından silinir.

Saklama 7gün, ayarlanabilir1–30gün. Süresi dolan kayıtlar günlük WP-Cron temizliğiyle silinir; WP-Cron kapalıysa gerçek cron ile çalıştırılmalıdır. Oturum başına ilk500 olay tutulur. JS engelleyen, izin vermeyen veya sekmesi görünmeyen ziyaretçiler aktif sayımda eksik olabilir. Eski ziyaret/sepet geçmişi geriye dönük oluşturulmaz.

## Doğrulama
- `node --test wordpress/tests/live-shopping-ui.cjs` (repo jsdom dependency).
- `docker run --rm -v "$PWD/wordpress:/work:ro" php:7.4-cli-alpine php /work/tests/live-shopping.php`
- PHP7.4 lint, mevcut `excel-offers.php` ve `ask-price.php` testleri.
- İzole WordPress6.8.3 / WooCommerce10.2.2 / MariaDB10.11 üzerinde admin/manager izinleri, iki misafir oturumu izolasyonu, kupon200→180, klasik ve Block checkout, CMP reddi, gizlilik dışa aktarımı, izin kaldırma doğrulandı.
- Gerçek tarayıcıda yönetici tablosu/detayı ve ziyaretçi popup/kupon uygulaması kontrol edildi. Canlı müşteri sitelerinde kurulum yapılmadı.

Tasarım ek doğrulaması: 32 PHP politika/tasarım kontrolü, 9 jsdom testi, şema1→2 geçişi, ayar sanitizasyonu, teklif tasarımının sabit kalması ve 100→90 kupon uygulaması geçti. Web tip kontrolü 28 mevcut hatada kaldı.

## 0.55.1 düzeltmeleri
Yönetici ziyaretleri takip edilir ve Yönetici etiketiyle ayırt edilir. Sayfa önbelleğindeki eski izin ayarına güvenmek yerine kimlik oluşturmayan güncel ayar isteği yapılır. İzin gereksinimi kapalıyken yeni ziyaretçi için izin sorulmaz; açık ret tercihleri korunur. Güncellemeden sonra eski 0.55.0 JavaScript’ini sunan site/CDN önbelleği temizlenmelidir.

Teklif penceresinde aramalı ve sayfalı Woo kupon seçimi, hızlı kupon oluşturma: kod, yüzde/sepet/ürün indirimi, tutar, süre, toplam limit ve minimum sepet. Varsayılan 30 dakika ve toplam tek kullanım; kişi başı bir kullanım, başka kuponlarla birleşmez. Kupon oluşturmak teklifi göndermez. Yetki ve nonce kontrolleri, aynı isteğin tekrarlanmasında mükerrer oluşturmayı önleme, geçersiz yüzde/tutar kontrolleri vardır.

Doğrulama: 12 jsdom testi, PHP kupon doğrulama testleri, gerçek WooCommerce’te yönetici etiketi ve izin gerektirmeyen misafir başlangıcı, kupon arama/oluşturma/tekrar deneme ve 100→87,50 tutar kontrolü.

## 0.56.0 — Ürün Performansı
Velocity → Ürün Performansı: Ürünler, Trafik kaynakları, Kupon dönüşümleri ve Fırsatlar. Bugün/dün/7gün/30gün/özel tarih (en çok366gün), arama, sıralama ve sayfalama. Yönetici ziyaretleri varsayılan hariçtir; filtreyle dahil edilir.

Görüntülemeler her sayfa açılışında, tekiller günlük oturum+ürün olarak sayılır; çok sekme heartbeat tekrarları sayılmaz. Sepet işlem/adet/günlük tekil sayıları ayrıdır. Sepete ekleme oranı aynı günlük oturumda hem görüntüleyen hem sepete ekleyenlerin oranıdır. Ürünler varyasyonların ana ürünü altında toplanır. Stoksuz görüntülemeler ayrıca sayılır.

30 dakika hareketsiz dolu sepetler WP-Cron ile yaklaşık5 dakikada bir, tur başına200 oturum işlenerek terk olarak sayılır; ziyaretçi geri dönerse veya sipariş verirse işaret geri alınır. WP-Cron devre dışıysa sunucu cron’u gereklidir. Öneriler≥20 görüntüleme/≤%5 sepet oranı,≥5 sepet/≥%50 terk,≥5 sepet/≤%20 sipariş ve≥5 stoksuz görüntüleme eşiklerini kullanır; düşük sipariş oranı kesin terk sayısı değildir.

İlk temas kaynağı izin verilen sınıflara indirgenir; ham URL sorgusu, UTM metni ve reklam tıklama kimliği saklanmaz. Kupon raporu yalnız Velocity tekliflerine aittir. Gönderilen/görülen/uygulanan ve aynı kuponu içeren ilişkili siparişler gösterilir; bu nedensellik kanıtı değildir.

Yalnız processing/completed siparişler net satışa sayılır. İptal/tam iade geri alınır, kısmi iade satır tutar/adetine yansır; satırsız iadeler kalan ürün gelirine orantılı dağıtılır. Net ürün geliri kargo/vergi hariçtir; para birimleri ayrı satırlardır. Bir siparişte birden çok kuponun gelirleri toplanmamalıdır. Sipariş özeti oluşturulma gününe yazılır; sonradan durum değişimi aynı güne yansır.

Günlük özetler kimliksizdir ve canlı oturumlar temizlense de kalır. Sipariş katkı tablosu, iade/iptal düzeltmeleri için Woo sipariş kimliğiyle ilişkilidir. Oturum içi günlük tekilleştirme en fazla2000 ürün/sekme anahtarı tutar; aşırı büyük oturumlarda yaklaşık sayım oluşabilir. Performans toplama hataları alışverişi kesmez ve PHP loguna genel hata yazar. Bu nedenle rapor operasyonel analizdir, muhasebe kaydı değildir. Geçmiş dönemler geriye dönük üretilmez.

Doğrulama: PHP7.4 syntax/policy testleri; UI etkileşim/güvenlik/filtre testleri; izole Woo’da çok sekme tekilleştirme, yönetici filtresi, gerçek checkout kupon/kaynak atfı, statü tekrarı, kısmi iade, iptal/geri alma, terk tekrar/gün değişimi testleri. Kalıcı entegrasyon testi yalnız localhost WP-CLI’da çalıştırılır: wordpress/tests/performance-integration.php.

## 0.57.0 — Satın Alma Hunisi
- Ürün Performansı → Satın Alma Hunisi: ürün görüntüleme, gerçek sepete ekleme, ödeme adımı ve net satışa dönüşüm. Sıralı günlük oturumlar; adım geçiş/kayıp sayıları ve genel dönüşüm. Tarihler site saat dilimindedir, yöneticiler varsayılan hariçtir.
- Doğrudan sepet/ödeme girişleri ürün hunisine katılmaz. Aynı gün sırası tamamlanmayan yol ertesi gün birleştirilmez. Checkout sayfası mevcut heartbeat'ten; hızlı checkout ayrıca mevcut sunucu hook'undan alınır. Query tabanlı sade kalıcı bağlantıda ödeme sayfası sinyali ayrıştırılamaz; sunucu checkout kanıtı kullanılır.
- Satış, işleniyor/tamamlandı statüsünde geçerli siparişi bulunan oturumdur; gerçek banka tahsilatı değildir. İptal/tam iade geri alınır, kısmi iade dönüşümü korur. Aynı oturumdaki birden fazla sipariş oranı şişirmez.
- Kimliksiz günlük huni satırları `vst_performance_funnel` tablosunda saklanır; rastgele huni anahtarı ziyaretçi adı/IP/URL içermez. Mevcut kısa ömürlü oturum kaydı bu anahtarla ilişkilidir. Sipariş katkı tablosu geri alma için huni anahtarını taşır. Şema4 yükseltmesi önceki performans verilerini korur. Huni geçmişe dönük doldurulmaz.
- Ziyaretçiye ek dosya/istek eklenmez; yalnız adım değiştiğinde huni yazılır. Rapor yalnız yönetim ekranında, tarih indeksiyle okunur.
- Doğrulama: PHP7.4 politika/lint, 20 JS testi, izole WooCommerce'de sıralama, tekrar sayım, çoklu sipariş, iptal/iade, tarih ve yönetici filtreleri; tarayıcıda dört adım görsel kontrolü.

## 0.57.1 — Oturum ayrıntıları ve medya seçimi
- Oturum ve Sepet / Özel Teklif sekmeleri; teklif taslağı sekme değişiminde korunur. Klavye okları ve Home/End ile sekme geçişi.
- WordPress medya penceresi native oturum dialog'u içine bağlanır; arka katmanda/inert kalmaz. Medya kapanınca odak seçme düğmesine döner.
- Dış boşlukta başlayıp biten tıklama detay penceresini kapatır. İçeriden dışarı sürükleme kapatmaz. Medya açıkken Escape yalnız medyayı kapatır. Kapanışta sayfa scroll kilidi ve medya katmanı temizlenir.
- Doğrulama: 21 JS testi geçti; gerçek WordPress medya kütüphanesinde seçim/forma aktarım ve dış boşluktan kapanış tarayıcıda doğrulandı.

## 0.58.0 — Özel sözleşme şablonları
- Velocity → Sözleşmeler: Mesafeli Satış Sözleşmesi ve Ön Bilgilendirme Formu için ayrı zengin metin editörleri. Yetki/nonce, boş/çok büyük içerik ve tanımsız değişken kontrolü. Eşzamanlı eski form kaydı yeni metni ezmez.
- İlk geçişte mevcut parametrik sayfa, yoksa son 50 WordPress sürümü içindeki en yeni parametrik metin, yoksa mevcut gömülü varsayılan kopyalanır. Kaynak editörde gösterilir; mağaza sahibi aktarılan metni/firma bilgilerini kontrol etmelidir. Açık sayfalar yazılmaz; ilk geçişten sonra checkout/e-posta onları okumaz. Şablonda shortcode çalıştırılmaz.
- Klasik checkout popup'ı özel şablonu canlı form/sepet bilgileriyle doldurur. Fatura ve ayrı teslimat alanları eşlenir; boş opsiyonel teslimat alanları faturadan doldurulmaz. Parametrelerdeki müşteri metinleri escape edilir.
- Yeni klasik checkout siparişlerinde şablon+değerler oluşturma sırasında dondurulur, sipariş numarası atanınca HTML kopyası order meta'ya kaydedilir. E-postalar bu kopyayı kullanır. Sipariş/şablon düzenlemeleri kopyayı değiştirmez. Gerçek pending/failed checkout yeniden denemesinde önceki kabul ayrı meta'da korunur ve yeni deneme kopyası üretilir; dosya adındaki belge hash'i eski eki ezmez.
- Eski siparişler sadece varsa mevcut HTML ekini tekrar kullanır; geçmiş onay belgesi uydurulmaz. Blocks checkout bu klasik sözleşme arayüzünün kapsamı dışındadır.
- Doğrulama: 21 sözleşme entegrasyon kontrolü, 21 JS testi, PHP7.4 lint; yerel gerçek checkout/snapshot, yetkisiz yazma reddi ve canlı sözleşme önizleme AJAX kontrolü. Yönetim ekranında editör/kaydetme tarayıcı testi; bağımsız inceleme bulguları giderildi.
