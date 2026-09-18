# Toplu SEO Editörü

Panelde **Pazarlama → Toplu SEO Editörü** açıldığında plan listesi görülür.
Listede adla arama, sıralama, ürün sayısı, yüzde ilerleme, maliyet ve zamanlama yer alır.
**Yeni ekle** ve taslaklardaki **Düzenle** işlemi solda beş adımlı düzenleyiciyi açar:
Ürünler ve kapsam → İçerik alanları → AI talimatları → Zaman ve bütçe → Özet ve onay.
Taslak kaydı aynı planın sürümünü artırır; yeniden onay özeti gerekir.
Başlatılmış planlar **İncele** ile takip edilir; kapsam değişikliği için **Kopyasını düzenle**
yeni taslak açar. Silme için plan taslak, iptal edilmiş veya tamamlanmış olmalıdır;
çalışan ürün işlemi varsa silme bekler. Silme, üretilen içeriği geri almaz ve kullanım
kayıtlarını korur.

Marka, kategori, ürün adı,
SKU/barkod, kaynak, stok/fiyat ve yayın durumları iç içe VE/VEYA koşullarıyla
birleştirilir. Tek tek seçim, SKU/barkod listesi ve tüm eşleşmeleri seçip belirli
ürünleri dışarıda bırakma desteklenir. Liste araması seçim kapsamını değiştirmez.
Bir plan en fazla 10.000 ürün içerir.

## İçerik ve prompt

Kısa/uzun açıklama, meta başlık, meta açıklaması ve meta anahtar kelimeler ayrı
ayrı seçilir. Her alan için boşları doldurma, mevcut içeriği iyileştirme veya
yeniden yazma kullanılabilir. Tedarikçiden son içe aktarılan bilgiler varsayılan
olarak kaynak bağlamına eklenir; bu seçenek kapatılabilir. Mevcut açıklamalar,
seçilen üretim alanlarından bağımsız kaynak olarak kullanılabilir. Kaynaklarda
belirgin kimlik/teknik çelişki varsa ürün incelemeye bırakılır.

Prompt panelden düzenlenir, adlandırılmış şablon olarak kaydedilir ve sonraki
planlarda kullanılabilir. Ücretsiz prompt önizlemesi AI çağrısı yapmaz. Onaylanan
plan ürün, kaynak, alan, model, ücret tarifesi ve prompt sürümünü saklar; sonraki
şablon değişikliği çalışan planı değiştirmez. Sistem kuralları seçilmeyen alanları
ve fiyat, stok, SKU gibi ticari verileri üretimden korur.

## Maliyet ve çalışma

Plan özeti, kesin ürün kapsamını, site hedeflerini, tahmini/üst maliyeti ve
çalışma aralığını gösterir. Maliyet tahmini ücretli çağrı değildir. Bütçe ve onay
sonrasında ürünler seçilen günlere/saatlere dağıtılır. Gerçek ücret sağlayıcının
bildirdiği token kullanımından hesaplanır. Her çağrı öncesi plan bütçesi ve aylık
kota için atomik rezervasyon yapılır. Belirsiz sağlayıcı sonucu otomatik olarak
tekrar ücretlendirilmez; inceleme gerektirir.

Plan duraklatılabilir, devam ettirilebilir veya iptal edilebilir. İptal daha önce
yazılan içeriği geri almaz. Başlamış sağlayıcı isteği iptal sırasında ücret
oluşturabilir; sonraki aşamalar durdurulur. Site senkronizasyonu tekrarında içerik
tekrar üretilmez. Günlük planlanan/gerçekleşen sayılar, aşamalar, ürün bazında
önce/sonra içerik, maliyet, hata ve site doğrulaması görülebilir; CSV indirilebilir.

Yalnız desteklenen WooCommerce hedeflerinin izin verilen içerik alanları
güncellenir. Meta alanları sitenin yapılandırılmış SEO eklentisine göre eşlenir.
Site yanıtı tek başına başarı sayılmaz; içerik yeniden okunarak doğrulanır.
Pazaryeri hedefleri site içerik güncellemesi olarak başarılı gösterilmez.

## Dağıtım ve doğrulama

0143 ve 0144 migration'ları web/worker başlamadan uygulanmalıdır. Yeni worker
`seo-content-runs` kuyruğunu tüketir; dakikalık zamanlayıcı PostgreSQL'deki zamanı
gelen işleri kuyruğa alır. Deploy öncesi mevcut feed/manual-sync/bulk-publish
kuyruklarına ek olarak `bull:seo-content-runs:active` sıfır olmalıdır.

Stok dışı “Fiyat Sorunuz” ve mağaza odaklı AI bağlantıları için WordPress paketleri
ayrıca kurulmalıdır: eklenti 0.53.0, tema 1.7.29. Panel deploy'u bunları müşteri
sitelerine kurmaz. Ayrıntılar: [WordPress sürüm notu](../wordpress/ASK-PRICE-RELEASE.md).

Otomatik doğrulamalar mock sağlayıcı/site testleri, gerçek geçici PostgreSQL
entegrasyon testleri, PHP davranış/sözdizimi testleri ve Next üretim derlemesini
kapsar. Canlı AI çağrısı ve canlı Woo/Elementor kabul testi yapılmamıştır.
