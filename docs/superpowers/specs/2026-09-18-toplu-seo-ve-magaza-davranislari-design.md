# Toplu SEO editörü ve mağaza davranışları

Tarih: 18.09.2026
Durum: Kullanıcı tercihleri işlendi; tasarım incelemesine hazır. Uygulama henüz başlamadı.

## Amaç ve kabul edilen tercihler

Pazarlama menüsünde marka/kategori koşullarıyla ürün seçen; maliyet ve işlem özetini
onaylattıktan sonra belirlenen süreye yayarak içerik üreten ve mevcut site yayınlarını
güncelleyen bir editör kurulacak. Kullanıcı ürün bazında ilerleme ve sonuç raporunu görebilecek.

Üç içerik modu olacak:

1. **Yalnız boş alanları doldur**: varsayılan; dolu alanlara dokunmaz.
2. **Mevcut içeriği iyileştir**: seçili alanlardaki içeriği kaynak alır; doğrulanabilir teknik
   bilgileri koruyarak anlatımı, başlıkları ve SEO metinlerini düzenler. Seçili boş alanları da
   mevcut ürün verilerinden doldurabilir. Yeni özellik, sertifika veya ölçü uyduramaz.
3. **Seçili alanları yeniden yaz**: yalnız seçili alanlar yeni içerikle değiştirilir;
   marka, model, SKU, uyumluluk gibi ürün gerçekleri kaynak kabul edilir.

Bu modlar üretim yönteminden bağımsızdır: **doğrudan üretim** ve **önce ürün analizi, sonra
üretim** seçenekleri mevcut tek ürün akışıyla tutarlı kalır.

Kullanıcı stokta olmayan üründe fiyatın tamamen gizlenmesini seçmiştir. Meta/JSON-LD ve
Merchant feed'indeki gerçek fiyat korunacaktır; Merchant Center uyumu garanti edilmeyecektir.
Bu tercih yeniden sorulmayacaktır.

## Yaklaşım ve sınırlar

Önerilen yaklaşım: mevcut AI sağlayıcılarını, fiyat kuralı koşullarını ve BullMQ altyapısını
kullanan, PostgreSQL'de kalıcı plan/ürün/aşama kayıtları tutan ayrı bir SEO iş akışı.

Alternatifler:
- Tarayıcıdan tek ürün çağrısını sırayla çalıştırmak: üç günlük işler, yeniden başlatma ve
  maliyet denetimi için uygun değil.
- Önce tüm içerikleri üretip her ürün için ayrı yayın onayı istemek: daha fazla editoryal
  kontrol sağlar ama kullanıcının tek plan onayıyla otomasyon hedefini karşılamaz.

Seçilen akışta plan onayı yeterlidir; her ürün için ikinci bir onay istenmez. Örnek üretim
isteğe bağlı ve ücretlidir; kendi tahmini gösterilerek açık bir butonla başlatılır. Planı
hazırlamak tek başına ücretli AI çağrısı yapmaz. Örnek üretim hiçbir siteye yazmaz.

İlk sürüm site güncellemesini mevcut WooCommerce yayınlarında destekler; desteklenmeyen
kanallar önizlemede açıkça gösterilir, başarıyla güncellendi sayılmaz. Yeni ürün yayını açılmaz.
Bu çalışma arama sıralaması veya harici AI tavsiyesi garantisi vermez.

## A. Toplu SEO editörü

### Ekran ve kapsam

Rota: `/marketing/seo-editor`; Pazarlama menüsüne eklenir.
Plan listesi, yeni plan editörü, onay özeti ve plan detay ekranı bulunur.

### Geniş ürün filtreleme ve seçim

Kullanıcının ek talebi: seçim marka/kategoriyle sınırlanmaz; ürün adında X geçen ürünler,
tek tek ürünler, yayındaki ve bekleyen ürünler dahil geniş bir sorgu oluşturucu hazırlanır.

Filtre grupları:

| Grup | Alanlar / seçenekler |
|---|---|
| Ürün kimliği | Ürün adı, SKU, barkod, model/MPN, tekil ürün kimlikleri |
| Sınıflandırma | Birden çok marka, kategori; kategori tam eşleşme ve alt yol kapsamı |
| Kaynak | Tedarikçi, feed, XML kaynaklı / manuel, kaynağı olmayan |
| Kanal ve yayın | Site/kanal; yayında, seçili sitede yayında değil, hiçbir sitede yayında değil, taslak, yayından kaldırılmış |
| İşlem durumu | İlk yayın kuyruğunda/çalışıyor, fiyat-stok veya içerik senkronu bekliyor, son denemesi başarısız |
| Stok ve fiyat | Stokta var/yok, stok aralığı; para birimi ve açıkça etiketlenmiş MSC liste fiyatı aralığı |
| İçerik | Kısa/uzun açıklama, meta başlık/açıklama/anahtar kelime boş/dolu; görsel, marka, kategori veya barkod eksik |
| AI ve SEO planı | Analizi var/yok; SEO planına alınmamış, bekleyen, çalışan, tamamlanan, başarısız; belirli plan ve son işlem tarihi |
| Kart ve tarihler | Kart aktif/pasif, oluşturulma/güncellenme tarih aralığı, seçili içerik alanlarının kilit durumu |

Metin operatörleri: içerir, içermez, eşittir, eşit değildir, ile başlar, ile biter, listededir,
listede değildir, boş, dolu. Sayılarda eşit/büyük/küçük/aralık; tarihlerde önce/sonra/aralık
kullanılır. Metin aramaları Türkçe büyük/küçük harfe duyarsızdır; SKU/barkod listeleri baştaki
sıfırları koruyan metinlerdir. SQL jokerleri kullanıcı metni olarak escape edilir.
Boş/dolu içerik denetimi yalnız HTML etiketi ve boşluk içeren açıklamayı da boş sayar.

VE/VEYA içeren iç içe koşul grupları desteklenir. Örnek:
`(marka = Kraf VEYA ürün adı Kraf içerir) VE seçili sitede yayında VE meta açıklaması boş`.
Koşul ağacı alan/operatör whitelist'i ile sunucuda doğrulanır; derinlik ve koşul sayısı
sınırları formda açıkça belirtilir. Desteklenmeyen sorgu sessizce genişletilmez.

Yayın durumu kartın aktif/pasif bayrağından ayrı hesaplanır. Bir kart A sitesinde yayında,
B sitesinde taslak olabilir; kanal koşulları aynı yayın kaydı üzerinde eşleşir. Çoklu site
seçiminde “seçilen sitelerin herhangi birinde / tamamında” ayrımı vardır. Site seçilmezse
“herhangi bir aktif sitede yayında / hiçbir aktif sitede yayında değil” açıkça etiketlenir.
“Bekleyen” tek bir belirsiz seçenek değildir: ilk yayını bekleyen kart, yayın kuyruğundaki
iş, mevcut yayının senkronunu bekleyen ürün ve AI içeriğini bekleyen ürün ayrı filtrelerdir.
Yayın ilişkisi bulunmayan ürünler “taslak yayın kaydı var” grubuyla karıştırılmaz.
Hata filtresi mevcut deneme/kuyruk kaydına dayanır; olmayan hata geçmişi uydurulmaz.
Yeni kayıtlar kaldırma olayıyla taslak durumunu ayırır; eski taslak kaydında kaldırma kanıtı
yoksa “yayından kaldırılmış” diye kesin sınıflandırılmaz.

Filtre sonucu arama/sıralama/sayfalama içeren tabloda gösterilir. Ürünler onay kutularıyla
tek tek seçilebilir; aramayla filtre dışında bulunan ürün ayrıca seçime eklenebilir.
Çok satırlı SKU/barkod yapıştırma desteklenir; bulunamayan ve birden fazla ürünle eşleşen
değerler ayrı gösterilir, belirsiz eşleşme otomatik eklenmez. Kaydedilmiş filtre şablonları
tenant'a özeldir; yeni planlarda tekrar kullanılabilir.

İki seçim biçimi bulunur: (1) yalnız açıkça işaretlenen ürünler, (2) tüm filtre eşleşmeleri.
İkincisi yalnız görünen sayfayı değil tüm sonuçları kapsar. Her iki biçimde açıkça eklenen
ürünler birleşime alınır, hariç tutulanlar son aşamada çıkarılır ve MSC kimliğiyle tekilleştirilir.
Filtre dışında eklenen ürünler ayrı rozetle belirtilir. Filtre değişikliği açık seçimleri sessizce
silmez; seçim sepeti ve nihai toplam her zaman görülebilir. “Seçimi temizle” ayrı eylemdir.
Çöp kutusundaki/silinmiş veya tenant dışı ürünler seçime eklenemez. Üst sınır varsa toplam
ve sınır gösterilir; sonuçlar sessizce kırpılarak maliyet hesabı yapılmaz.

Filtre sayısı, tekil eklenen, hariç tutulan ve nihai seçilen sayıları gösterilir. Nihai ürün
sayısı maliyet hesabı ve plan onayının temelidir. Önizleme, tümünü seçme, sayım ve onayda
aynı sunucu tarafı sorgu sözleşmesi kullanılır. Site JOIN'leri ürünleri çoğaltmaz. Sayfalama
sunucudadır; bütün katalog tarayıcıya yüklenmez. Filtre şablonu dinamiktir, onaylanan planın
ürün listesi ise sabittir; yeni eşleşen ürünler mevcut onaylı plana kendiliğinden girmez.

Yayını olmayan/bekleyen kartlarda yalnız içerik üretilip karta kaydedilir. Sitede güncelleme
yapılamayacağı onay özetinde belirtilir; bu kartlar SEO işi nedeniyle otomatik yayınlanmaz.
Bu ürünlerde tamamlanma kart içeriğinin kaydıyla, yayındaki ürünlerde hedef site doğrulamasıyla
ölçülür; raporda “kartta hazır” ile “sitede doğrulandı” ayrı sayılır.

Seçilebilir alanlar: kısa açıklama, uzun açıklama, meta başlık, meta açıklaması, meta anahtar
kelimeler. Ürün adı, SKU, barkod, fiyat, stok, boyutlar ve mevcut ürün URL'si bu işin yazma
kapsamında değildir. Mevcut içerik, talimatlar, hedef kelimeler ve aynı siteye ait iç linkler
editörde önizlenebilir. Önce/sonra görünümü ürün detayında bulunur.

MSC içeriği ortak olduğundan site filtresi yalnız ürün seçimini daraltır; siteye özel ayrı
MSC içeriği varmış gibi davranılmaz. Onay özeti her ürünün etkilenecek mevcut WooCommerce
yayınlarını gösterir. Ortak kart güncellenir ve kapsamda açıkça gösterilen yayınlar senkronlanır.
İçerik alanı gönderimi kapalı yayınlar listelenir; sessizce atlanıp başarılı sayılmaz.
Bu ilk sürüm siteye özel içerik varyantları oluşturmaz. Kullanıcı etkilenecek yayın kapsamını
kabul etmeden plan başlatılmaz.

### Onay ve sabit plan

Taslak kaydetmek kuyruk oluşturmaz. Plan hazırlama sunucuda adayları sayar ve bir sürüm üretir.
Özet: ürün sayısı, alanlar/mod, AI yöntemi ve model, mevcut analizlerin kullanılma sayısı,
yeni analiz sayısı, etkilenecek siteler, hariç tutulanlar, tahmini maliyet ve süre.

Onayda ürünler ve hedef yayınlar kalıcı kayda alınır; onaylayan kullanıcı/zaman, plan sürümü,
model ve maliyet tarifesi saklanır. Tekrarlanan onay isteği ikinci iş oluşturmaz.
Ayar/filtre/model/bütçe değişikliği onayı geçersiz kılar ve yeni özet gerektirir.
Sonradan eşleşen ürünler kendiliğinden plana girmez. Sonradan yayından kaldırılan veya kimliği
değişen site ürünü atlanır; yeni kimliğe sessizce yazılmaz.

### Zamanlama

Başlangıç tarihi, saat dilimi (varsayılan Europe/Istanbul), tamamlanma hedefi/gün sayısı ve
çalışma saatleri belirlenir. Örneğin 900 ürün/3 gün günlük yaklaşık 300 ürün hedefler;
küçük işler çalışma penceresine dağıtılır. Süre bir hedeftir: sağlayıcı/site limitleri ve
hatalar nedeniyle gecikme varsa gösterilir; üç günde bitme garantisi verilmez.

Cron yalnız vadesi gelen kayıtları BullMQ'ya aktarır. Ürün aşamaları kısa ve bağımsız işlerdir;
üç gün açık tutulan tek bir job olmaz. Sunucu/worker yeniden başladığında kayıtlı aşamadan
sürdürülür. Tamamlanan plan otomatik tekrarlanıp yeniden ücret oluşturmaz.

### Maliyet ve bütçe

Tahmin: gerçek prompt uzunlukları, analiz ihtiyacı, alan/mod, çıktı token sınırları ve paneldeki
model giriş/çıkış tarifesine dayanır. Beklenen toplam ve temkinli üst tahmin ayrı gösterilir.
USD temel alınır; TRY gösterilirse kur ve hesaplama zamanı belirtilir. Eksik tarife ücretsiz
sayılmaz; maliyet bilgisi tamamlanmadan ücretli plan onaylanamaz.

Kullanıcı bütçe tavanı koyar. Her ücretli çağrıdan önce aynı tenant/plan bağlamında atomik
bütçe rezervasyonu yapılır; paralel işler aynı bütçeyi iki kez kullanamaz. Yeni çağrı için
gereken pay yoksa plan bütçe nedeniyle duraklar. Aylık paket kotası ayrıca uygulanır.

Model kullanım verisi aşama/ürün/plan ile ilişkilendirilerek kalıcı kaydedilir. Ücretli analiz,
içerik ve yeniden üretimler ayrı izlenir. Sağlayıcının yanıt vermediği fakat ücretlendirmiş
olabileceği istekler sıfır maliyet olarak sunulmaz: belirsiz kullanım gösterilir, rezervasyon
korunur ve kör yeniden üretim yapılmaz. Sağlayıcı faturasıyla mutlak eşitlik vaat edilmez.
Sistem kendi yeni çağrılarını bütçeye göre durdurur; bilinmeyen sağlayıcı maliyetleri raporlanır.

Mevcut `generateText` çağıranlarını bozmadan kullanım bilgisi döndüren ortak bir iç katman
oluşturulur. Mevcut fire-and-forget kullanım logu tek başına bütçe defteri olarak kullanılmaz.

### İşlem ve güvenilirlik

Ürün aşamaları: bekliyor → analiz (gerekiyorsa) → içerik üretimi → içerik doğrulama → kartta
kayıt → siteye gönderim → sitede doğrulama → tamamlandı. Analiz ve üretilmiş içerik kalıcıdır;
site hatasında AI tekrar çağrılmaz. Geçerli mevcut analiz kullanılabilir; yoksa yeni analiz
maliyeti önceden özete dahildir.

AI çıktısı alan tipleri, izin verilen HTML ve içerik sınırlarıyla doğrulanır. Bozuk/kesilmiş
JSON onarılarak sessizce başarılı ilan edilmez. Teknik bilgi yetersizliği veya geçersiz çıktı
ürün bazında inceleme/hata durumuna geçer. Ürün metinleri talimat değil güvenilmeyen veri
olarak prompt'a eklenir. Belirlenen mağaza dışına iç link oluşturulmaz.

Plan hazırlanırken ilgili alanların eski değerleri/sürümleri alınır. Kaydetme sırasında aynı
alanlar sonradan kullanıcı veya başka plan tarafından değişmişse sessizce ezilmez; çakışma
raporlanır. Stok/fiyat gibi ilgisiz değişiklikler içerik çakışması sayılmaz. Planın bilerek
seçtiği içerik alanları değiştirilebilir; başarılı yazılan alanlar feed'in ezmemesi için kilitlenir.
Önceki içerik, yeni içerik ve kilit bilgileri saklanır; bu sürümde otomatik toplu geri alma yoktur.

Siteye yalnız onaylanan içerik alanları gönderilir; tam ürün yeniden yayını kullanılmaz.
Meta alanları kanalın SEO eklentisine göre eşlenir. HTTP 2xx tek başına başarı değildir:
gönderilen alanlar tekrar okunup semantik olarak karşılaştırılır. Meta okuması kısıtlıysa
sonuç doğrulanamadı olarak görünür; uygun Velocity REST desteğiyle doğrulama sağlanır.
Birden çok sitede ürün ancak tüm hedeflerin sonucu kaydedilince terminal duruma geçer;
kısmi başarı ayrı gösterilir. Fiyat/stok/görseller yeniden yazılmaz.

Geçici hatalar sınırlı, gecikmeli yeniden denemeye girer; kimlik doğrulama veya bütçe hataları
planı duraklatabilir. Aynı MSC/alan için eşzamanlı plan yazmaları kilit/sürüm kontrolüyle
önlenir. Belirsiz AI çağrısı sonucunda sınırsız tekrar yoktur. Redis kaybolsa dahi PostgreSQL
kayıtlarından iş durumları yeniden oluşturulabilir; job kimlikleri aşama ve sürümle benzersizdir.

Duraklatma yeni çağrıları durdurur; başlamış ücretli çağrı iptal edilmiş sayılmaz ve sonucu
saklanır. İptal gelecekteki aşamaları durdurur; yapılmış site değişikliklerini geri almaz.
Devam/yeniden deneme yalnız eksik aşamalardan ilerler ve bütçe kontrolünden geçer.

### Takip ve rapor

Plan kartları: toplam, tamamlanan, başarısız, atlanan, kalan; üretilen içerik ve doğrulanmış
site güncellemeleri ayrı sayılır. Yüzdeler gerçek kalıcı aşama sonuçlarından hesaplanır;
geçen zamandan yapay ilerleme üretilmez. İşlenen yüzde ile başarı yüzdesi ayrı gösterilir;
hatalar varken yeşil “tamamı başarılı” görünmez.

Detay tablosu: ürün adı/SKU, aşama, hedef site, önce/sonra içerik, tokenlar, bilinen maliyet,
belirsiz kullanım, deneme sayısı, hata, başlangıç/bitiş ve doğrulama zamanı. Arama, filtre,
sıralama ve sayfalama bulunur. Günlük hedef/gerçekleşen ve tahmini bitiş güncellenir.
Plan ve ürün raporları indirilebilir; formül enjeksiyonuna karşı dışa aktarılan hücreler korunur.

Kalıcı tablo grupları: planlar, plan ürünleri, hedef yayın/aşama sonuçları, AI çağrı/maliyet
kayıtları. Büyük içerik DB'de saklanır, kuyruk yükü kimliklerle sınırlıdır. Tenant'a ait her
tabloda RLS ve sunucu tarafı erişim kontrolü vardır. Cron keşfi dışındaki erişimler withTenant
kullanır. Worker modülleri request oturumuna veya Next server action'a bağımlı olmaz.

## B. Mağaza odaklı “Yapay zekâya sor”

Eklentideki mevcut prompt şablonu ve tema fallback'i tutarlı hale getirilir. Ürün adı/model,
SKU, mağaza adı, ürün bağlantısı ve varsa doğrulanmış satın alma/kargo/iade bilgileri kullanılır.
Prompt, bu mağazadaki ürünü açıklamasını, rakip mağaza önerisi yerine mevcut ürün bağlantısını
kullanmasını ister. Belgelenmemiş güvenlik/sertifika/kargo garantisi eklenmez. Harici sohbet
asistanının talimata uyacağı garanti edilmez; site içi yeni sohbet servisi bu kapsamda yoktur.

Varsayılan prompt güncellenir. Mağazanın özel prompt'u varsa sessizce üzerine yazılmaz;
yönetim ekranından mağaza odaklı şablona geçilebilir. Eski varsayılanı kullanan siteler yeni
varsayılana taşınır. Tamamen gizlenen fiyat AI buton metnine/panoya görünür fiyat olarak
sızdırılmaz; “güncel fiyatı mağazadan sorunuz” bağlamı kullanılır. URL ve metinler escape edilir.

## C. Stok yokken fiyatı gizle / Fiyat Sorunuz

Ürün düzenleme > Fiyatlandırma sekmesinde stok yokken görünen bir seçenek eklenir:
**“Stokta yokken fiyatı gizle ve Fiyat Sorunuz göster”**. Varsayılan kapalıdır.
Ayar stok geri gelince kaybolsa da değeri korunur; sitede fiyat otomatik tekrar görünür.

MSC'de boolean ayar saklanır; Woo yayın/senkron akışında Velocity ürün metasına taşınır.
Yalnız ayar değişmesi de siteye gönderim oluşturur; fiyat değişmesini beklemez. Eklenti
bulunmuyorsa panel bunu bildirir, sitede uygulandı saymaz. Ayarı kapatmak site metasını da
kapatır; eski “Fiyat Sorunuz” durumu kalmaz.

Eklenti gerçek ürün fiyatını sıfırlamaz veya Woo get_price filtresini bozmaz. Yalnız müşteriye
gösterilen fiyat bileşenini değiştirir. Ürün detayı, liste kartları, desteklenen Velocity/Elementor
fiyat bileşenleri, varyasyon seçimi ve varsa ek fiyat gösterimleri kontrol edilir. Stoklu
varyasyonun fiyatı görünür; stok dışı seçili varyasyon için metin gösterilir. Sipariş üzerine
satılabilir backorder ürünleri otomatik stok dışı sayılmaz. “Fiyat Sorunuz” kendi başına satın
alınabilirlik veya stok durumunu değiştirmez.

Woo fiyat verisi, fiyat hesapları, API, merchant feed'i, meta/JSON-LD sayısal fiyatı korunur.
Yapılandırılmış stok durumu gerçek stokla uyumlu kalır. Kullanıcıya ve botlara farklı görünür
sayfa sunulmaz. Bu özellik bir Merchant Center uyum çözümü olarak tanıtılmaz.

Resmi kaynak (18.09.2026 kontrolü):
https://support.google.com/merchants/answer/7052112?hl=en-GB
Google stokta olmayan ürün için de landing page üzerinde fiyatın açıkça görünmesini ister.
Kullanıcı bu sınırı öğrenerek tam gizlemeyi tercih etmiştir.

## Uygulama sırası ve doğrulama

1. SEO ortak üretim katmanı, veri modeli/RLS, maliyet ve onay sözleşmesi.
2. Aşamalı worker/cron, kontrollü içerik gönderimi ve site doğrulama.
3. Editör, onay ekranı, ilerleme, ürün detayları ve raporlar.
4. Eklenti/tema AI prompt değişiklikleri.
5. Fiyat ayarı, panel-senkron-eklenti bağlantısı ve fiyat/schema ayrımı.

Testler: üç modun alan davranışı; iç içe VE/VEYA koşulları, Türkçe metin ve SQL jokerleri;
sayfalama dışında tümünü seçme, tekil ekleme/hariç tutma, SKU/barkod belirsizliği ve sıfırları;
çoklu kanalda herhangi biri/tamamı eşleşmesi, farklı yayınların yanlış birleşmemesi;
yayını olmayan kartta içerik üretip otomatik yayın açmama; sayım-seçim-maliyet tutarlılığı;
boş HTML içeriği; filtre şablonlarının tenant izolasyonu; onaysız iş başlamaması; çift onay;
bütçe rezervasyon yarışı; provider kullanımının bilinmemesi; aynı içeriğin sync retry'da
tekrar üretilmemesi; restart sonrası devam; içerik çakışması; RLS; site 2xx fakat alanları
uygulamama; kısmi site başarısı; pause/cancel; saat dilimi ve günlük plan; stok dönüşü,
backorder/varyasyon; görünür fiyat gizliyken gerçek fiyat ve JSON-LD'nin korunması.

Web/db tsc baseline ölçülüp yeni hata eklenmediği doğrulanır; web build ve PHP syntax
kontrolleri yapılır. WP ve desteklenen tema/Elementor çıktıları görünür fiyat ve schema
bakımından ayrı test edilir. Ücretli gerçek AI denemesi ve canlı toplu plan kendiliğinden
başlatılmaz. Dağıtım öncesi aktif işler kontrol edilir; yeni SEO kuyruğu da bu kontrole eklenir.

Panel/worker deploy'u eklentiyi güncellemez. Eklenti/tema ayrı sürüm ve dağıtım paketiyle
hazırlanır; hangi sitenin gerekli sürüme sahip olduğu görünür olur. Önceki toplu kaldırma
bugfix'i ve müşteri raporları bu tasarım commit'ine dahil edilmez.

## 18.09.2026 uygulama onayı ve ek kararlar

Kullanıcı “Süper, o halde bunu yapalım” diyerek uygulamayı onayladı. Üretilecek her alan için
ayrı mod seçilebilir. Kaynaklar hedef alanlardan bağımsızdır: tedarikçinin son başarılı feed
okumasındaki açıklama/teknik verileri ve kartın mevcut içeriği kaynak olarak kullanılır.
Tedarikçi kaynak seçeneği varsayılan açıktır. Açık teknik çelişki varsa inceleme için durulur.

Prompt yönetim panelinden düzenlenebilir. Tenant'a özel kaydedilmiş şablonlar ve plan içindeki
prompt editörü bulunur. Önizlemede gerçek ürüne uygulanacak talimat/kaynak görülebilir.
Değiştirilebilir editoryal talimatlar, veri güvenliği/çıktı şeması/uydurmama kurallarını devre
dışı bırakamaz. Onaylanan plan şablon metnini ve sürümünü snapshot olarak saklar; şablondaki
sonraki düzenlemeler aktif planı etkilemez. API anahtarları prompt veya rapora eklenmez.
