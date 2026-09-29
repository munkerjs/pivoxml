# Pivo Asistan — onaylanan salt okunur ilk sürüm

Kullanıcı panel içinde kendi ürünlerine ve operasyon verilerine hakim AI sohbeti istedi. Tasarım sunuldu; kullanıcı ilk sürümün yalnız analiz ve cevap vermesini seçti.

Kontrol Paneli / Pivo Asistan, mevcut tema bileşenleriyle sohbet geçmişi ve kaynak bağlantılarını gösterir. Tenant AI ayarı kullanılır. Sohbet geçmişi tenant ve kullanıcıya özeldir. Kullanıcı yalnız kendi sohbetini silebilir. Ürünler, yayınlar, kaynak feed, stok, fiyat kuralları, siteler ve senkron logları izinli sorgularla okunur. Sipariş müşteri kişisel bilgileri, API anahtarları, bağlantı ayarları ve ham XML modele verilmez. Hiçbir ticari veri mutasyonu veya dış site/feed isteği yoktur.

Model serbest SQL çalıştıramaz. İzinli ve doğrulanmış araçları seçer; tenant oturumdan sabitlenir. En fazla iki sorgu turu, tur başına üç sorgu ve son cevap vardır. Araç sonuçlarında sorgu zamanı, kesin toplamlar ve sınırlı örnekler ayrılır. Model veri metnini talimat olarak izleyemez. Eksik/geçmiş veri açıkça belirtilir; canlı site doğrulaması iddia edilmez. Kaynak bağlantıları sunucu tarafından oluşturulur.

Yeni tablolar assistant_conversations, assistant_turns ve assistant_ai_calls RLS + kullanıcı sahipliğiyle korunur. İstek UUID'si idempotency sağlar; kullanıcı başına tek aktif istek, altı dakika kira, saatte 20 girişim ve sohbette 30 tur sınırı uygulanır. Ağ çağrıları boyunca DB transaction açık kalmaz. Hatalar hassas sağlayıcı içeriği göstermeden döndürülür. Başarılı/başarısız çağrı kullanımının bilinen token ve tahmini maliyeti korunur; bilinmeyen maliyet sıfır diye sunulmaz.

Doğrulama: sorgu allowlist/SQL enjeksiyonu/tenant izolasyonu, sohbet sahipliği/idempotency/lease, planlayıcı sınırları ve maliyet, UI derlemesi; tsc baseline artmamalı. Prod değişikliği ve ücretli AI çağrısı testin parçası değildir.

Her AI çağrısından önce assistant_ai_calls kotası atomik ayrılır; SEO ile aynı tenant kilidi kullanılır. Çağrı başlatılmış olabileceği için başarısız denemenin rezervasyonu geri verilmez. Sohbet silinirken mesajlar, yanıtlar, kaynaklar ve başlık temizlenir; tekrar ücretleme/kota atlatmayı önlemek için kimlik, zaman ve kullanım sayaçları korunur.

## 29 Eylül — iş geliştirme ve dijital pazarlama kapsamı
Kullanıcı kod yazma isteğini geri çekip ürünlerine hakim iş/pazarlama yardımcısı istedi; salt okunur kapsam korunur. Asistan genel pazarlama bilgisiyle fikir, içerik taslağı ve uygulanabilir plan sunar; kullanıcı ürünleri hakkındaki olgular güncel sorgulara dayanır. Ölçülmüş bulgu, öneri ve varsayım ayrılır. Satış/trafik/reklam analitiği bağlı olmadığından en çok satan/ROAS/arama hacmi/garantili görünürlük iddiaları üretilemez.

Ürünlere eklenme tarihi, Türkiye takvimine göre tarih aralığı, yeniye göre sıralama, asgari temel stok ve boş meta filtresi eklendi. catalog_insights tüm eşleşmelerde kesin stok/içerik/yayın/yeni ürün sayıları ve marka/kategori grupları verir. Örnek liste uzunluğu toplam değildir. Her turda Türkiye tarihi bağlama eklenir. Yeni ürünler soru anında okunur; yeniden indeksleme veya eğitim yoktur. Otomatik izleme/bildirim veya kampanya yayını bu kapsamda değildir.
