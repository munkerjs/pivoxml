# Velocity Storefront 0.55.1 — Canlı alışveriş

## Kurulum ve kullanım
1. `velocity-storefront-0.55.1.zip` dosyasını WordPress → Eklentiler → Yeni eklenti ekle → Eklenti yükle üzerinden mevcut sürümün üzerine yükleyin.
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
