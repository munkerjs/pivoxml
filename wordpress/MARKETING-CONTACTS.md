# Velocity Pazarlama Kişileri

- WordPress → Velocity → **Pazarlama Kişileri**: e-posta arama, durum filtresi, sıralama, 30 kayıtlık sayfalama, izin geri çekme ve kalıcı silme.
- Bir sayfaya **`[velocity_newsletter]`** kısa kodunu ekleyin. Ayrı, varsayılan işaretsiz izin kutusu gereklidir. WordPress gizlilik sayfası tanımlıysa bağlantısı gösterilir. Bu sayfanın metnini mağazanızın uygulamasına göre düzenleyin.
- Modül **e-posta göndermez**, sipariş/müşteri adreslerini otomatik olarak pazarlamaya dahil etmez. Adres sahipliği doğrulanmaz; bu **tek aşamalı izin** formudur. Kayıt, adres sahibinin kimliğini kanıtlamaz.
- Siteye ait ayrı tabloda e-posta, kaynak, ilk izin tarihi (UTC), izin metni/sürümü, durum ve geri çekme tarihi saklanır. Aynı e-posta kaydı çoğaltılmaz; ilk izin kanıtı korunur. Geri çekilmiş izin kamuya açık formdan yeniden açılamaz.
- **Tüm izinli kişileri CSV indir** bütün izinli kayıtları aktarır; ekran arama/durum filtresinden bağımsızdır. UTF-8 BOM, standart CSV sütunları ve Excel formül enjeksiyonu koruması vardır. 500 kayıtlık parçalarla okunur.
- CSV sütunları: `email,status,source,consented_at_utc,consent_version,consent_text,unsubscribe_url`. İleti hizmetine e-posta sütununu aktarın; diğerlerini izin kaydı/özel alan olarak eşleyin. `unsubscribe_url` kişiye özel gizli bağlantıdır; CSV'yi güvenli tutun. Bağlantı önce onay gösterir, yalnız form gönderilince izni geri çeker.
- **CSV anlık görüntüdür.** İleti hizmetindeki abonelikten ayrılma/engelleme listesiyle otomatik çift yönlü eşitleme yoktur. Her gönderimden önce güncel izin ve engelleme durumunu değerlendirin; sağlayıcınızın abonelikten ayrılma mekanizmasını da kullanın. WordPress kimlik doğrulama tuzları değişirse eski kişisel bağlantılar geçersiz olur.
- Kalıcı silme e-posta ve izin geçmişini kaldırır; daha sonra aynı adres yeni izin verebilir. İzni geri çekmek geçmişi korur. Bu özellik tek başına KVKK/İYS veya diğer mevzuata uygunluk garantisi değildir.
- Form nonce, görünmez tuzak alan ve IP başına kısa süreli hız sınırı kullanır. Ham IP saklanmaz. Yoğun saldırılar için sunucu/CDN koruması ayrıca gerekebilir. Tam sayfa önbelleği nonce süresinden uzun tutulmamalıdır.

Yerel doğrulama: `php wordpress/tests/marketing-contacts.php`
