# Pivomart — Durum (2026-10-30 sabahı)

> **01.11.2026:** Tema 0.2.23 ile PivoXML ekibine teslim edildi — güncel durum `docs/TESLIM.md` ve `docs/GELISTIRICI-REHBERI.md`. Aşağısı 30.10 sabahının tarihsel kaydıdır.

## Nasıl bakılır

Yerel test sitesi Docker'da çalışıyor: **http://localhost:8090**. İçinde Lider'in 23.147 ürünü, kategorileri, markaları ve menüleri var. Müşteri, sipariş, yorum ve şifre verisi yok; görseller canlı siteden gösteriliyor.

- Başlatmak için: `cd ~/Projects/pivomart/dev && docker compose up -d`
- Yönetim paneli: http://localhost:8090/wp-admin. Kullanıcı adı ve şifre `dev/.local-admin.txt` dosyasında; bu yalnız yerel bir hesap.
- Tema ayarları: Panel → **Pivomart**.

## Bitenler (Parça 1)

- **Çekirdek:**
  - bileşen kaydı (her bileşen = bir klasör)
  - alan şeması ve güvenli temizleme
  - 12 sütunlu düzen modeli
  - sayfa başına tek CSS + tek JS paketi
  - parça önbelleği
  - "mağaza bilgileri" tek kaynağı: kargo eşiği/ücreti WooCommerce'ten canlı okunur
- **Sayfalar:**
  - header + mega menü (782 kategori anında yüklenir)
  - mobil menü ve alt çubuk, footer (Merchant uyumlu işletme bilgileri)
  - ürün kartı (4 stil), kategori sayfası (filtreler, hızlı filtreler, sayfa yenilenmeden filtreleme, daha fazla yükle)
  - ürün detay sayfası, sağdan açılan sepet, sepet/ödeme/hesap görünümü
  - favoriler, hızlı bakış, 404
- **Ürün sayfasındaki pazarlama kancaları:**
  - son 30 günün en düşük fiyatı, kazanç tutarı
  - ücretsiz kargo durumu, PivoXML teslimatı, kesim saati sayacı
  - gerçek stok ve "Son N ürün" çubuğu
  - Hemen Al
  - tükendi → "gelince haber ver" (KVKK onaylı) + stokta olan alternatifler
  - bu ürünün alternatifleri (Yukarı satışlar; boşsa aynı marka ve kategoriden otomatik), sıkça birlikte alınanlar (Çapraz satışlar)
  - uyumlu modeller (ürün düzenleme ekranında yeni kutu)
  - güven kutuları, yapışkan satın alma çubuğu, son gezilenler
- **Ana sayfa:**
  - bileşenler: slider, banner, kayan şerit, kategori vitrini, ürün vitrini (kaydırmalı/ızgara/sekmeli), güven kutuları, marka şeridi, metin, görsel+metin, boşluk
  - Lider ön ayarı: mevcut ana sayfanın karşılığı
- **Yönetim ekranı:** mağaza bilgileri, marka/renk, header, kart/liste, ürün sayfası ve footer ayarları; sayfa düzeni (JSON); önbelleği temizle.

## Ölçümler (yerel, önbelleksiz, Docker üzerinde)

| Sayfa | Üretim süresi | Tema CSS | Tema JS | DOM |
| --- | --- | --- | --- | --- |
| Ana sayfa | 0,24 sn | 39 KB | 16 KB | 1.681 |
| Kategori | 0,12 sn | 37 KB | 18 KB | 1.422 |
| Ürün | 0,10 sn | 45 KB | 26 KB | 885 |
| Sepet | 0,09 sn | 38 KB | 15 KB | 563 |

Bugün canlıda Woodmart ile önbelleksiz üretim 2,8 sn; sayfa başına 80 CSS + 79 JS dosyası yükleniyor. Pivomart'ta tema 1 CSS + 1 JS yüklüyor; kalan birkaç dosya PivoXML ve WooCommerce eklentilerinden geliyor.

Doğrulamalar:
- Kanca denetimi (`dev/bin/hooks.sh`): tüm standart WooCommerce kancaları doğru sırada çalışıyor.
- Duman testi (`dev/bin/smoke.sh`): geçti.
- Birim testleri (`npm test`): 125 test geçti.
- Kargo eşiği WooCommerce'te 1.750 yapıldı; tüm sayfalarda güncellendiği doğrulandı, sonra 2.500'e geri alındı.

## Sıradakiler

1. **Parça 2:** sürükle-bırak düzenleyici. Şu an düzenler Panel → Pivomart → Sayfa düzenleri'nde JSON olarak düzenleniyor.
2. **Parça 3:** demo galerisi ve diğer demolar.
3. **Parça 4, Lider'e geçiş:**
   - Woodmart'a özel Elementor parçalarıyla yapılmış sayfaların taşınması: İletişim, yasal sayfalar, Yardım, Sipariş Takip, Footer v2, Sipariş Tamamlandı bloğu
   - Woodmart favori listelerinin taşınması
   - "Google ile giriş" gerçekten kullanılıyor mu kontrolü
   - sunucuda şifreli test sitesi, sunucu ölçümü, canlıya geçiş (Woodmart'a tek tık dönüş)

## Notlar

- **PivoXML eklentisi:** `VST_Merchant::gtin` WooCommerce'in iç meta anahtarını (`_global_unique_id`) doğrudan okuyor ve hata ayıklama modunda uyarı veriyor. Ayrıca eklentinin bazı CSS/JS dosyaları her sayfada yükleniyor (canlı alışveriş, büyüme, fiyat sor). Bunlar eklenti tarafında küçük düzeltmeler.
- **"Fırsat Ürünleri" sayfası:** şu an Lider'de indirimli ürün olmadığı için boş görünüyor; indirim girilince kendiliğinden dolacak.
- **Ana sayfa bannerındaki "%100 Orijinal Ürün Garantisi" ifadesi:** görselin kendi içinde. Muadil ürün de satıldığı için Merchant açısından gözden geçirilmesi iyi olur.
