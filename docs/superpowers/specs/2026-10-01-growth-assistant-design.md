# Pivo Pazarlama Asistanı

Kullanıcı 1 Ekim'de site bazlı öner/onayla/uygula/izle/durdur tasarımını onayladı ve uygulama istedi. Gemini mevcut tenant entegrasyonu kullanılır; model katalogdan seçilir. Önceki sohbet tasarımı onayı esastır, yeniden onay beklenmez.

## Akış ve kapsam
Site seçimi → son 30 günlük Velocity ürün/kaynak/kupon/huni raporu + Pivo yayın/maliyet/sipariş özetleri → deterministik fırsat seçimi → AI açıklamalı öneriler ve günlük rapor → taslak kampanya düzenleme → önizleme ve açık onay → Velocity'ye idempotent kampanya yayınlama → günlük sonuç kayıtları → durdurma. Fiyat değiştirmek yerine ilk uygulama güvenli banner/ürün vitrini/popup kampanyalarıdır; fiyat önerileri manuel öneri olarak kalır. Mevcut canlı alışveriş mekanizmasıyla uyumlu kampanyalar, kupon isteğe bağlı. Serbest PHP/JS/shortcode yürütme yok. Kayıtlı şablonlu [velocity_campaign id="..."] üretilir. Popup kitleleri tüm ziyaretçiler/sepeti olanlar; ürün sayfası/sepet/tüm site yerleşimleri; gösterim sınırı ve bitiş tarihi. Kupon mevcut Woo kuponundan seçilir, geçerliliği WP tarafından doğrulanır. Kampanya durdurma redeemed kupon/siparişleri geri almaz.

## Güvenlik ve maliyet
Her tabloda tenant RLS; kanal tenant aidiyeti; her action üyelik/modül/abonelik yetkisi. AI yalnız doğrulanmış JSON taslak üretir. DB/ürün metinleri güvenilmeyen veri. Para hesapları kodda. Net kâr vaadi yok; mevcut maliyetli siparişler için tahmini katkı. Para birimleri birleşmez. Analitik günlük tekil oturum toplamıdır, gerçek dönem tekili değildir. Eski kayıp veriyi uydurmaz.
Site başına aylık USD limit, çağrıdan önce atomik en kötü durum rezervasyonu, kullanım alınırsa gerçek maliyet, belirsiz hata rezervasyonu tutar. Model ücretleri katalogdan, eksik/0 ücret otomatik çalışmayı engeller. Günlük zamanlama kullanıcı açarsa çalışır. Yeni kampanya kendi kendine yayınlanmaz. Görsel üretimi ayrı onaylı ücretli işlem; mevcut Gemini sağlayıcısı; anahtar istemciye gitmez. Görseller Pivo depolamasına kaydedilir, önizlenir, yayınlamaya ayrı onay.

## İzleme
Her rapor ve kampanyanın öncesi/sonrası sayıları saklanır. Kampanya tıklama/gösterim ölçümü; satış artışı nedensel başarı iddiası değildir. Kupon kullanım/veri kapsamı ayrı gösterilir. Öneri üretimi yeni sonuç geçmişini kullanır. Periyodik işler lease ile tekilleştirilir; hatalar güvenli Türkçe döner. Eski plugin veya yalnız ck/cs kimliği açık kurulum uyarısı verir. Uzak uygulama tekrar denenebilir, aynı UUID aynı kampanya; durdurma da idempotent. API raporları yönetici izni ister; ziyaretçi uçları kişisel bilgi sızdırmaz.

## Arayüz
Asistan içinden Pazarlama Asistanı bağlantısı. Site seçici; Genel Bakış / Öneriler / Kampanyalar / Raporlar / Ayarlar sekmeleri. Filtrelenebilir sıralanabilir tablo, modal editör/önizleme, ayrı üretim ve yayın onayları. Ayarlarda model, prompt, aylık limit, günlük analiz. Başlangıçta otomatik analiz kapalı.
