# Fiyat kurallarını siteye ayırma

Kullanıcının onayladığı akış: Kuralları seç, ortak hedef siteyi belirle, yeni oranları yerel taslakta düzenle, önce/sonra kapsamını gör ve tek onayla uygula.

- [x] Tablo seçimi ve geniş düzenleme penceresi; yüzde puan artışı ve satır bazlı değerler.
- [x] Tüm-siteler kapsamını reddet; tek-site kurallarını yerinde güncelle; çoklu kapsamı ayır.
- [x] RLS transaction içinde kaynak satırları kilitle, sürümleri denetle, koşulları ve SQL timestamp sırasını koruyarak kopyala.
- [x] Yalnız hedef sitedeki eşleşen değişmiş aktif kural yayınlarını bir kez pending işaretle; son senkron değerlerini ve içerik alanlarını koru.
- [x] Yayın snapshot'larından sonra güncel kuralları okuyarak worker yarışını düzelt.
- [x] Normal düzenleme formlarında da eski sürümün kapsamı geri getirmesini engelle.
- [x] Gerçek PostgreSQL testleri: çift uygulama, diğer site izolasyonu, stale/foreign/global/invalid girdi, rollback, eşzamanlı istekler, mikrosaniyeli kural sırası, pending CAS.
- [x] Tarayıcıda mobil ve masaüstü kontrolü, son derleme ve tip baseline doğrulaması.
- [ ] Aktif işler sıfırken yedek, main push, GitHub dağıtımı ve canlı servis doğrulaması.

Sınırlar: Bir işlem en fazla 200 kural; global kapsam istisna modelimiz olmadığından desteklenmez. Taslak pencere kapanınca atılır. Herhangi bir mevcut fiyat veya kapsam kurulum sırasında değiştirilmez.
