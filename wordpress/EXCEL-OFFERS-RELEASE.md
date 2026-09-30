# Excel teklif koruması — eklenti 0.54.0

Panel ve worker deploy'u WordPress eklentisini güncellemez. Kurulum paketi:
`apps/web/public/wp/velocity-storefront-0.54.0.zip`. Bu çalışma canlı siteye kurulmadı.
Pozitif Excel stoğu yalnız `/velocity/v1/status` içinde `excel_offers_v1: true`
bildiren sitelere gönderilir. Klasik Woo checkout desteklenir; Woo Checkout Block
kullanılıyorsa yetenek kapalıdır ve panel gönderimi görünür hatayla reddeder.

Teklif maliyeti/fiyatı/stok/kotası XML kartını değiştirmeyen kanal görünümüdür.
Teklif stoğu, kaynak kalan stok eksi güvenlik payı ve kalan satış kotasının küçüğüdür.
Süre dolması veya güvenlik sınırına ulaşma stok sıfır ve teyit bekleme durumudur.
Kotası biten ya da kullanıcı tarafından sonlandırılan teklif XML kaynağına döner;
manuel kaynakta stok sıfır olur. Fiyat/stok alan seçimi bu güvenlik geçişlerini engellemez.

Site, son onay zamanından eski revizyonları reddeder; aynı revizyonun stok isteği
site stokunu artıramaz. Aynı revizyonda kapanmış teklif yeniden açılamaz. Yeni dosya
onayı yeni revizyon getirir. Native sipariş stok azaltımı ve REST ürün yazımı aynı
ürün bazlı MySQL advisory lock ile sıralanır. Kilit alınamazsa işlem hata verir.
İptal/iade stok artışı yeni tedarikçi sayımı sayılmaz; teklif kotası yeniden açılmaz.
Woo'nun yerleşik stok ve rezervasyon kontrolleri korunur, backorder kapatılır.

Sepette süre, minimum/paket miktarı, mevcut stok ve güncel ürün fiyatı doğrulanır.
Süresi dolan ürün satın alınamaz. Bu bir merkezi, siteler arası rezervasyon servisi
değildir: profil tek Woo kanalına ayrılmış kota kullanır. Woo çekirdeğini atlayarak
SQL ile stok yazan eklentiler veya özel checkout/ERP akışları bu sözleşmenin dışındadır.
Canlı Woo ödeme ve eşzamanlı sipariş kabul testi henüz yapılmadı.

Yerel doğrulama: `src/lib/excelManagement/runtime.test.ts` ve ağsız PHP doubles
`wordpress/tests/excel-offers.php`. Paket üretimi: `wordpress/velocity-storefront/build.sh`.

Ürün bazında Excel Yönetimi → Fiyat ve ödeme ayarları bölümündeki
“Excel koşulları sağlanmazsa ödemeyi engelle” tercihi varsayılan açıktır.
Kapalı tercih `_vst_excel_checkout_guard=no` olarak siteye gönderilir; yalnız
Excel'e özel purchasable/sepet/ödeme kontrolleri atlanır. Woo'nun kendi stok
kontrolleri, kotanın senkronla sıfırlanması, revizyon ve iade stok koruması ile
sipariş satırına teklif kimliği yazılması devam eder. Yeni dosya yüklemeleri
ürünün overrides.checkoutGuard tercihini korur. Değişiklik bir sonraki site
senkronunda uygulanır; eksik metadata geriye uyum için açık kabul edilir.
