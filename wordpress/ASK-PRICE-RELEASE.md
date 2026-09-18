# Stok dışı fiyat ve mağaza odaklı AI — 0.53.0 / tema 1.7.29

MSC Fiyatlandırma sekmesindeki “Stokta yokken fiyatı gizle ve Fiyat Sorunuz göster”
seçeneği yalnız stok sıfır veya altındayken görünür. Stok geri geldiğinde kaydedilmiş
tercih korunur. SQL migration: `0144_msc_ask_price.sql`.

Woo metadata: `_vst_ask_price_when_out_of_stock` = `yes` / `no`. Ayarı kaydetmek,
fiyat/stok aynı olsa bile yayını `askPriceWhenOutOfStock` pending alanıyla işaretler.
Bu alan yayın fiyat/stok alan seçimlerinden bağımsız gönderilir. Etkin ayar ve ayar
değişimleri `/velocity/v1/status` yeteneğini kontrol eder; eski/yok eklenti başarılı
sayılmaz, senkron geçmişinde yükseltme ihtiyacı görünür. Woo yanıtında meta da doğrulanır.

Sayısal fiyat, `get_price`, Woo REST fiyatları, Merchant ve JSON-LD değiştirilmez.
Woo fiyat HTML'i, Velocity tema fiyat bileşenleri, Elementor Woo fiyat bileşeni,
varyasyon seçimi ve Velocity paket fiyatları bu görünürlük politikasını izler.
Backorder (`onbackorder`) fiyatı gizlenmez; stoklu varyasyon fiyatı görünür.
Özel üçüncü taraf bileşenlerinin doğrudan sayısal fiyat render etmesi desteklenmez.

AI varsayılan şablonu mağaza/ürün bağlantısını kullanır; garanti uydurmaz.
Yalnız önceki varsayılan metne birebir eşit kayıtlar taşınır. Özel prompt korunur;
WP yönetimindeki “Mağaza odaklı varsayılan şablona geç” seçeneği isteğe bağlıdır.
Gizlenen fiyat AI bağlantısı/pano metnine yer tutucu üzerinden eklenmez; ayarlı
varyasyonlu ürünün statik AI metni de fiyat yerine mağazadan sorma bağlamı kullanır.

Dağıtım sırası: migration + panel/worker sürümü ve ayrı eklenti/tema paketleri.
Panel deploy'u müşterideki WordPress eklentisini kurmaz. Bu çalışma canlı kurulum,
ücretli AI çağrısı veya deploy yapmaz. Zip dosyaları `apps/web/public/wp/` altındadır.
Merchant Center görünür fiyat gereksinimiyle uyum garanti edilmez (kullanıcının
onayladığı tam fiyat gizleme tercihi).

Doğrulama: `wordpress/tests/ask-price.php` (izole WordPress/Woo test doubles),
`src/lib/msc/askPrice.test.ts` (eksik/eski eklentiyi reddetme), tüm PHP dosyalarında
PHP 8.2 syntax kontrolü. Canlı Woo/Elementor tarayıcı kabul testi henüz yapılmadı.
