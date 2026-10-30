# Pivomart — Popup'lar (tasarım)

Durum: kullanıcı onayladı (2026-10-30). Bülten altyapısı (`pm_subscribers`, `pm_nl_subscribe()`) bu tasarımdan önce
yapıldı (commit `00e54e1`) ve popup'ın bülten türü onu kullanır.

## Amaç

Woodmart'taki popup özelliğinin hız ve Google kurallarına uygun karşılığı. Mağaza yöneticisi panelden birden çok popup
tanımlar; her sayfa görüntülemesinde **en fazla bir** popup açılır.

Kapsam dışı: A/B testi, sürükle-bırak popup tasarımı (Parça 2), SMS.

## Türler

| Tür | İçerik | Sonuç |
|---|---|---|
| `campaign` | görsel, başlık, metin, düğme (bağlantı ya da kampanya seçimi) | Kampanya seçilirse popup kampanyanın bitişiyle kendiliğinden kapanır. |
| `newsletter` | görsel, başlık, metin, e-posta + açık rıza kutusu | `pm_nl_subscribe( email, 'popup:<id>' )`. Kupon açıksa yeni aboneye kişiye özel kupon. |
| `info` | başlık, metin, isteğe bağlı bağlantı | Duyuru. |

### Hoş geldin kuponu (bülten türü, isteğe bağlı)

- Yalnız `pm_nl_subscribe()` sonucu `new` olan **ve** bu e-postayla hesabı ya da siparişi olmayan kişiye üretilir.
- WooCommerce kuponu: kod `HG-XXXXXX` (6 rastgele büyük harf/rakam), `individual_use`, `usage_limit = 1`,
  `usage_limit_per_user = 1`, `email_restrictions = [email]`, `date_expires = şimdi + N gün`, tür yüzde ya da sabit,
  isteğe bağlı en az sepet tutarı. Kupon açıklamasına kaynak popup yazılır.
- Kod ekranda gösterilir (kopyala düğmesi) ve hoş geldin e-postasına eklenir.
- Kayıtlı/eski aboneye kod verilmez: "Bu e-posta adresi zaten kayıtlı. Hoş geldin kodu yeni abonelere özeldir."

## Yönetim (panel)

`pm_popup` yazı türü, Pivomart menüsü altında "Popup'lar". Başlık = yönetim adı. Tek meta kutusu, değerler `_pmp`
(JSON) metasında:

- **İçerik:** tür, görsel (ortam kütüphanesi), başlık, metin, düğme metni + bağlantı ya da kampanya (`pm_campaign`).
- **Tetikleyici:** `delay` (saniye, 0–120), `scroll` (%10–90), `exit` (çıkış niyeti).
- **Hedef:** sayfalar (tümü / anasayfa / seçili kategoriler / seçili ürünler / seçili sayfalar / kampanyalar),
  cihaz (tümü / mobil / masaüstü), kitle (herkes / misafir / üye), ziyaretçi (herkes / ilk kez / tekrar gelen).
- **Zaman:** başlangıç ve bitiş tarihi (boş = süresiz).
- **Sıklık:** oturumda bir / X günde bir / kapatınca bir daha gösterme. Bülten türünde kayıt olan bir daha görmez.
- **Öncelik:** sayfa sırası (menu_order). Aynı sayfaya uyan birden çok popup varsa önceliği yüksek olan tek popup.
- **Kupon (yalnız bülten):** aç/kapa, yüzde/sabit, değer, geçerlilik günü, en az sepet.
- Liste ekranında sütunlar: tür, durum (yayında/zamanlanmış/bitti), gösterim, tıklama, kayıt.

## Sitede çalışma

### Hiç açılmadığı yerler

Sepet, ödeme, sipariş tamamlandı, Hesabım sayfaları, yönetici önizleme çubuğu dışındaki `?pm_partial=1` istekleri.

### Sunucu (sayfa başına)

`PopupRules::candidates( $popups, $ctx )` sayfa bağlamına (anasayfa/kategori/ürün/sayfa kimliği, şimdiki zaman)
uyan **yayında** popup'ları süzer ve önceliğe göre sıralar. Sonuç footer'da küçük bir satır içi JSON olarak basılır:
`{ id, trigger, value, device, audience, visitor, freq, days, type }` (içerik yok, ≤ 1 KB). Uyan popup yoksa hiçbir
şey basılmaz ve popup JS'i yüklenmez.

Popup listesi `pm_popup` kayıt/silme işleminde temizlenen bir önbellekten (`Cache` grubu `popups`) okunur.

### İstemci (`components/popup/script.js`, yalnız aday varsa kuyruğa girer)

1. Cihaz, kitle (`body.logged-in`), ziyaretçi (`localStorage pm_seen` ilk ziyaret tarihi) ve sıklık
   (`localStorage pm_pop_<id>` / `sessionStorage`) denetlenir; ilk uyan aday seçilir.
2. Tetikleyici beklenir:
   - `delay`: sayfa yüklendikten X saniye sonra.
   - `scroll`: sayfanın %X'i kaydırılınca.
   - `exit`: masaüstünde fare pencerenin üstünden çıkınca (sayfada ≥ 5 sn geçtikten sonra);
     mobilde sayfanın ≥ %30'u kaydırıldıktan sonra hızlı yukarı kaydırmada.
3. Tetiklenince içerik `GET /wp-json/pivomart/v1/popup/<id>` ile alınır (sunucuda HTML, önbellekli). Popup CSS'i
   aynı anda `<link>` ile yüklenir. Sayfa açılışında popup'a ait hiçbir içerik/görsel/CSS indirilmez.
4. Gösterim: `<dialog>` benzeri katman (`role="dialog"`, `aria-modal`, odak tuzağı, Esc ve arka plana tıklama ile
   kapanır, kapatınca odak eski yerine döner, sayfa kaydırması kilitlenir). Hareket azaltma tercihine uyar.
5. Sayaçlar: gösterim, tıklama (düğme), kayıt `navigator.sendBeacon` ile `POST /pivomart/v1/popup/<id>/hit`.

### Görünüm

- Masaüstü: ortada kart, en çok 520 px (görselli türde görsel üstte, 2:1).
- Mobil: alttan açılan panel, en çok ekran yüksekliğinin %60'ı (Google'ın rahatsız edici geçiş reklamı kuralı:
  içerik kapatılmaz). Kapatma düğmesi ≥ 44 px.
- Sayfa öğeleri kaymaz (katman `position: fixed`), LCP'ye etkisi yok (içerik tetiklenince gelir).

## Güvenlik

- Yönetim: `manage_woocommerce` yetkisi, nonce; tüm alanlar türüne göre temizlenir (metin `sanitize_text_field`,
  metin alanı `sanitize_textarea_field`, bağlantı yalnız http(s) `esc_url_raw`), çıktıda kaçış.
- REST içerik ucu yalnız **yayında** ve tarihi geçerli popup'ı döner; taslak/özel içerik sızmaz.
- Bülten kaydı mevcut uçla aynı korumalar (aynı kaynak, bal küpü, IP başına hız sınırı). Kupon üretimi bu
  korumaların arkasında ve e-posta başına bir kez.
- Sayaç ucu: aynı kaynak denetimi; yalnız sayı artırır (atomik `UPDATE … + 1`).

## Dosyalar

- `inc/core/PopupRules.php` — saf: aday süzme (sayfa bağlamı, tarih, öncelik), sanitize şeması. Birim testli.
- `inc/woo/popups.php` — yazı türü, meta kutusu + kayıt, liste sütunları, REST (içerik, sayaç), kupon üretimi,
  footer JSON, önbellek temizleme, istisna sayfaları.
- `components/popup/` — `component.json`, `render.php` (popup içeriği HTML'i), `style.css`, `script.js`.
- `inc/woo/newsletter.php` — hoş geldin e-postasına isteğe bağlı kupon satırı.
- `tests/unit/PopupRulesTest.php`.

## Test

- Birim: `PopupRules` (anasayfa/kategori/ürün/sayfa eşleşmesi, tarih penceresi, öncelik, kampanya bitişi, sanitize).
- Yerel tarayıcı: üç türü de oluştur; delay/scroll/exit tetikleyicileri; mobil alt panel; sıklık; bülten + kupon
  üretimi (kupon kısıtları WooCommerce'te doğrulanır); sepet/ödemede açılmaması; sayaçlar.
- Hız: popup olan ve olmayan sayfada açılışta indirilen dosyaların değişmediği (ağ isteği listesi) kontrol edilir.
