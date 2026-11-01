# Sayfa düzeni düzenleyicisi v2 — tasarım

Durum: kullanıcı onayladı (31.10.2026). Hedef: Pivomart → Anasayfa / Footer / Diğer sayfa düzenleri ekranı, açık kutu +
seçim listesi kalabalığı yerine sade, sürükle-bırak bir "sayfa kurucu" olsun. **Kayıt biçimi değişmez** (`Layout`
JSON'u, `pm_save_layout`), mevcut düzenler aynen açılır.

## Ekran

- **Tuval (sol/orta):** sayfa, alt alta **bölüm kartları**. Bölüm kartında ⠿ tutamacı, "Bölüm N", ayarlar (dişli),
  çoğalt, sil. Kartın içinde bileşenler **12 sütunlu ızgarada gerçek genişlikleriyle** (masaüstü `span.lg`) kare
  "döşeme" olarak durur: simge, bileşen adı, alt satırda başlık/görünüm adı, cihazda gizliyse simge. Döşemeye tıklamak
  onu seçer; ⠿ ile aynı ya da başka bölüme sürüklenir. Bölümün sonunda "+ Bileşen" döşemesi; bölümler arasında ve
  en sonda "+ Bölüm ekle" çizgisi.
- **Ayar paneli (sağ, yapışkan):** seçili bileşenin ya da bölümün ayarları. Bileşende: üstte simge + ad + kapat;
  "İçerik" (bileşen alanları — mevcut alan çizimleri, WordPress editörü dahil) ve "Görünüm" (varyant kartları,
  cihaz başına genişlik düğmeleri Tam / 3/4 / 2/3 / Yarım / 1/3 / 1/4, cihazda gizle simgeleri). Bölümde: genişlik
  (Kutulu / Geniş / Tam), arka plan renk örnekleri, üst/alt boşluk düğmeleri, cihazda gizle.
  Dar ekranda (< 1200 px) panel sağdan kayan çekmece olur.
- **Bileşen galerisi:** "+ Bileşen" açılır pencere; kategoriye göre gruplu simgeli kartlar (ad + kısa açıklama),
  arama kutusu.
- **Kaydet çubuğu:** altta yapışkan; "Kaydedilmemiş değişiklikler var" uyarısı, Kaydet, Sitede gör. Değişiklik
  varken sayfadan çıkarken tarayıcı uyarır.
- Gelişmiş: ham JSON en altta katlı kalır.

## Teknik

- Tek dosya `assets/admin/layout-editor.js` (derlenmez); veri `window.PMLE` (+ bileşen `description`).
- Tuval ve panel ayrı çizilir: panelde yazarken tuval yeniden çizilse de panel (ve içindeki WordPress editörü)
  bozulmaz. Editörler yalnız panelde; panel değişirken önce içerik kaydedilip editör kaldırılır.
- Sürükle-bırak: HTML5 DnD; bölüm ↔ bölüm, bileşen → bileşenin önü/arkası ya da bölümün sonu.
- Erişilebilirlik: döşemeler düğme (klavyeyle seçilir), sürükle-bırakın yanında panelde "yukarı/aşağı taşı" düğmeleri.
