# Pivomart ↔ PivoXML (velocity-storefront) entegrasyon sözleşmesi

Bu belge, PivoXML'i geliştiren ekip/ajan içindir: Pivomart temasıyla **tam uyum** için PivoXML'in verileri
**nereye, hangi biçimde** yazması, hangi kancalara/önceliklere güvenebileceği ve neyi yapmaması gerektiğini anlatır.
Tema veriyi yalnız okur; eklentinin koduna dokunmaz. Tema: `~/Projects/pivomart/theme/pivomart` (Woodmart'ın yerini alır).

> **Güncel sürüm: Pivomart 0.2.36 + Pivomart Child 1.0.0** (04.11.2026) — paketler:
> `pivomart-0.2.23.zip`, `pivomart-child-1.0.0.zip`. Lider'de bu sürüm canlı ve **alt tema (pivomart-child) etkin**.
> Değişiklik özeti 9. bölümde, faksfotokopi.com geçişi 12. bölümde, **Lider yapısını birebir aktarma 13. bölümde**
> (ayar dosyası: `pivomart-ayarlar-lider-yapisi-faksfotokopi.json`). Bundan sonraki süreçleri PivoXML ekibi yönetir;
> tema geliştirme rehberi `docs/GELISTIRICI-REHBERI.md`.

### Altın kurallar (özet)

1. **Veriyi WordPress/WooCommerce API'si üzerinden yazın, ham SQL ile değil.** Tema fiyat geçmişini ve ilişki
   tablosunu `added_post_meta` / `updated_post_meta` / `deleted_post_meta` kancalarıyla tutar; doğrudan
   `UPDATE wp_postmeta` bu kayıtları atlar (yasal fiyat kanıtı kaybolur).
2. **Kuralı sunucuda, Woo filtresiyle koyun; yalnız jQuery/JS ile değil.** Sepet çekmecesi, kart adet seçici ve
   "uyumlu ürünler" WooCommerce **Store API** (`/wp-json/wc/store/v1/cart/*`) ile çalışır; sayfa JS'i hiç yüklenmez.
3. **Woo'nun standart kancalarını kaldırmayın/yeniden tanımlamayın.** Tema kendi düzenini bu kancalar üzerine kurar
   (aşağıda öncelik tablosu).
4. **Varlıkları (CSS/JS) yalnız gereken sayfada yükleyin; `<head>`'de engelleyici script bırakmayın.** Hedef
   PageSpeed ≥ 95 (mobil + masaüstü).
5. **Google Merchant ve Türk fiyat yönetmeliği önce gelir:** muadilde OEM markası yok; kanıtlanamayan indirim yok.

Genel kurallar:

- Veri **ürün metası** olarak yazılır. Üç yoldan biri kullanılabilir (hepsi aynı sonucu verir):
  1. Eklentinin kendi PHP kodu içinden: `update_post_meta( $product_id, '<anahtar>', $deger )` ya da
     `$product->update_meta_data( '<anahtar>', $deger ); $product->save();`
  2. WooCommerce REST API: `PUT /wp-json/wc/v3/products/<id>` gövdesinde `meta_data` (örnek aşağıda).
  3. Toplu: `POST /wp-json/wc/v3/products/batch` içinde `update[].meta_data`.
- Değer yoksa meta **silinir** (boş dizi yazmak yerine `delete_post_meta`). Tema boş veriyi göstermez.
- Merchant (Google "yanlış beyan") kuralları geçerlidir: tema muadil üründe OEM marka/yetkili satıcı izlenimi
  vermez (`VST_Merchant_Policy::is_compatible()` kullanılır).

---

## 1. Uyumlu / bağlantılı ürünler — `_pm_related` (YENİ)

Ürün sayfasında **Sepete ekle düğmesinin hemen altında** "Bu makineyle uyumlu etiketler", "Doldurmak için uyumlu
mürekkepler" gibi kutular gösterir. Kutudan tek dokunuşla sepete eklenir (paketli üründe en az adetle).

**İki yönlüdür:** A ürünü B'yi bağlarsa, B'nin sayfasında da A görünür (başlığı `reverse_label`). Yani ilişkiyi
**yalnız bir taraftan** yazmak yeterlidir (ör. yalnız yazıcıya etiketleri yaz; etiketlerin sayfasında yazıcı
kendiliğinden çıkar). İki taraftan da yazılırsa tema tekrarları birleştirir.

### Biçim

Meta anahtarı: `_pm_related` — değer: **JSON metni** (dizi). Her öğe bir gruptur:

```json
[
  {
    "key": "etiket",
    "label": "Bu makineyle uyumlu etiketler",
    "reverse_label": "Bu etiketle uyumlu makineler",
    "skus": ["17215", "12660"],
    "ids": [],
    "source": "pivoxml"
  }
]
```

| Alan | Zorunlu | Açıklama |
|---|---|---|
| `key` | hayır | Grup kimliği (a-z, 0-9, `-`, `_`; en çok 40). Aynı üründe benzersiz olsun. |
| `label` | hayır | Bu ürünün sayfasındaki başlık. Boşsa "Uyumlu ürünler". En çok 80 karakter. |
| `reverse_label` | hayır | Bağlanan ürünlerin sayfasındaki başlık. Boşsa "Bununla uyumlu ürünler". |
| `skus` | `skus` veya `ids` | Bağlanan ürünlerin **SKU**'ları. Önerilen yol: ürün henüz içeri alınmamış olsa bile SKU ile yazılabilir; ürün geldiğinde kendiliğinden eşleşir. |
| `ids` | `skus` veya `ids` | Bağlanan ürünlerin WordPress ürün kimlikleri. |
| `source` | evet | PivoXML her zaman `"pivoxml"` yazar. `"manual"` grubu mağaza yöneticisinin elle seçtiğidir. |

Sınırlar: ürün başına en çok 8 grup, grup başına en çok 60 bağlantı (sayfada ilk 24 gösterilir; ilk 4 açık,
"Tümünü gör" ile gerisi). Stoktaki ürünler önce, tükenenler sonda; yayımda olmayan/gizli ürünler gösterilmez.

### Önemli: yöneticinin elle eklediği grubu koruyun

Mağaza yöneticisi ürün düzenleme ekranında (Bağlantılı ürünler sekmesi → "Uyumlu ürünler") elle grup ekleyebilir;
bu grup aynı metada `"source": "manual"` olarak durur. PivoXML yazarken **oku → `source != "manual"` grupları
kendi verinle değiştir → `manual` grubu olduğu gibi bırak → yaz** sırasını izlemelidir:

```php
$cur    = json_decode( (string) get_post_meta( $id, '_pm_related', true ), true ) ?: array();
$manual = array_values( array_filter( $cur, fn( $g ) => ( $g['source'] ?? '' ) === 'manual' ) );
$new    = array_merge( $pivoxml_groups, $manual ); // $pivoxml_groups: yukarıdaki biçimde, source=pivoxml
$new ? update_post_meta( $id, '_pm_related', wp_json_encode( $new, JSON_UNESCAPED_UNICODE ) )
     : delete_post_meta( $id, '_pm_related' );
```

### WooCommerce REST örneği

```http
PUT /wp-json/wc/v3/products/38172
Content-Type: application/json

{ "meta_data": [ { "key": "_pm_related",
  "value": "[{\"key\":\"etiket\",\"label\":\"Bu makineyle uyumlu D1 etiketler\",\"reverse_label\":\"Bu etiketle uyumlu makineler\",\"skus\":[\"17215\",\"12660\"],\"source\":\"pivoxml\"}]" } ] }
```

(Yerelde doğrulandı: yanıt 200, tema tablosu anında güncellenir.)

### Tema tarafı (bilgi)

- Meta her eklendiğinde/değiştiğinde/silindiğinde `wp_pm_relations` tablosu o ürün için yeniden yazılır
  (iki yönlü okuma tek sorgu). Ek bir çağrı gerekmez.
- Toplu içe aktarımdan sonra tutarsızlık şüphesi olursa: `wp pivomart relations rebuild`.
- Kod: `theme/pivomart/inc/core/Relations.php` (biçim + testler), `theme/pivomart/inc/woo/relations.php`.

### Örnek kullanım senaryoları

| Ürün | `label` | `reverse_label` | Bağlananlar |
|---|---|---|---|
| Etiket makinesi | Bu makineyle uyumlu etiketler | Bu etiketle uyumlu makineler | Uyumlu şerit/etiket SKU'ları |
| Beyaz tahta kalemi | Doldurmak için uyumlu mürekkepler | Bu mürekkeple doldurulabilen kalemler | Dolum mürekkebi SKU'ları |
| Yazıcı | Bu yazıcıyla uyumlu kartuş ve tonerler | Uyumlu yazıcılar | Kartuş/toner SKU'ları |
| Laminasyon makinesi | Uyumlu laminasyon poşetleri | Bu poşetle uyumlu makineler | Poşet SKU'ları |

---

## 2. Temanın bugün okuduğu diğer PivoXML verileri

| Veri | Nerede | Tema ne yapar |
|---|---|---|
| **Ürün videoları** `_pm_videos` (meta, JSON dizi: `{"type":"youtube","id":"<11 karakter>","title"?}` ya da `{"type":"file","url":"https://…/v.mp4","mime":"video/mp4","title"?}`; en çok 10) (YENİ 0.2.28) | Ürün | Galeri görselinin sağ altında "Videoyu İzle"; izleme penceresi (YouTube çerezsiz oynatıcı / sitenin kendi video dosyası, yalnız tıklanınca yüklenir); birden çok videoda alt seçiciler. Boş/bozuk meta = buton yok. Dosyayı PivoXML eklentinin `POST /videos/sideload` ucuyla (≥0.70.0) sitenin medya kütüphanesine indirir. Kod: `Pivomart\Videos::parse` (`inc/core/Videos.php`). |
| `_pm_compat_models` (meta, metin, her satır bir model) | Ürün | "Uyumlu modeller" çipleri (ör. yazıcı model adları); aramaya bağlanır. PivoXML doldurabilir. |
| `_vst_free_shipping` = `yes` | Ürün | "Bu ürün kargo bedava" bilgisi; ücretsiz kargo çubuğu hesabı. |
| En az adet / artış (`woocommerce_quantity_input_args` filtresi, `VST_Bundle`) | Eklenti | Kart, sepet, çekmece ve "uyumlu ürünler" düğmeleri bu adımla artar; Store API aynı kuralla doğrular. |
| Yetkili satıcı (`vst_settings.authorized_sellers`, `VST_Authorized_Seller::auto_render`) | Eklenti ayarı | Kart fiyatın altına (öncelik 15) taşınır; belge yoksa/muadilse gösterilmez. |
| Teslimat tahmini (`VST_Plugin::instance()->delivery`, öncelik 25) | Eklenti | Tükenmiş üründe tema bu satırı gizler (Merchant). |
| Kargo takip (`_vst_tracking_number`, `_vst_tracking_carrier`, `_vst_tracking_url`) + `wc-vst-shipped`, `wc-vst-production` durumları | Sipariş | Hesabım → Sipariş ayrıntısında takip kutusu ve renkli durum etiketleri. |
| Marka (`_vst_brand`) + `VST_Merchant_Policy::clean_brand/is_oem/is_compatible` | Ürün | Kartta ve "X ürünlerini inceleyin" satırında görünen marka. Muadil üründe OEM marka gösterilmez. |
| Adet paketi / Çok Al Az Öde (`_vst_bundle`, JSON, `"enabled":true`) | Ürün | `/cok-al-az-ode/` listesi ve Kampanyalar sayfası bu metadan beslenir. |
| `_vst_free_shipping` = `yes` | Ürün | `/ucretsiz-kargo-urunleri/` listesi. |
| `VST_Free_Shipping::badged()` | Eklenti | Ürün sayfası kargo rozeti. |
| "Fiyat Sorunuz" (`_vst_ask_price_when_out_of_stock` = `yes`, `VST_Ask_Price`, fiyat filtresi öncelik 100) | Ürün | Tükenmiş üründe fiyat yerine "Fiyat Sorunuz"; tema fiyat filtreleri (15, 20) daha önce çalışır, eklentinin çıktısı son sözü söyler. Yerelde doğrulandı. |
| Stok durumu (`_stock`, `_stock_status`) | Ürün | Ürün stoğa girince tema "Stoğa girince haber ver" listesindekilere e-posta atar (`woocommerce_product_set_stock_status`). |
| İletişim formu (`.vst-cf`) | Kısa kod | Tema İletişim sayfasında biçimlendirir. |
| Banka seçimi: `_chosen_bank_index`, `_chosen_bank_name` (sipariş meta) | Sipariş | Tema ödeme ekranında banka seçtirir ve **aynı anahtarlara** yazar; eklenti bu anahtarları okuyorsa değiştirmeyin. |
| **Ürün ziyaret istatistiği** `{prefix}vst_performance_daily` (`kind='product'`, `dimension`=ürün ID, `is_admin=0`, `day`, `visitors`) (YENİ 0.2.0) | Tablo | "Çok ziyaret edilenler" vitrin kaynağı (`most_viewed`) ve ürünsüz kategori sayfasındaki sekme: son 30 günde `SUM(visitors)` sırası. Tablo yoksa ya da boşsa sekme gizlenir. **Tablo adı, bu sütunlar ve `kind='product'` / `dimension`=ürün ID anlamı değişirse bize haber verin.** Kod: `pm_most_viewed_ids()` (`inc/woo/sources.php`). |
| Canlı alışveriş izni: `VST_Live_Shopping::settings()['enabled']`, tarayıcıda `localStorage` `vst_live_consent` (`yes`/`no`), `vst_live_forget_pending` = `1`, düğme `.vst-live-revoke` (YENİ 0.2.0) | Eklenti + tarayıcı | Hesabım → Gizlilik ve izinler ile footer'daki "Gizlilik tercihleri" penceresi bu izni gösterir/kaldırır. Kaldırınca tema `vst_live_consent=no` ve `vst_live_forget_pending=1` yazar → **PivoXML bir sonraki sayfa yüklemesinde toplanan veriyi silmeli.** Misafirde `.vst-live-revoke` düğmesi gizlenir (tek yer footer). Anahtar adları değişirse bize haber verin. |
| Sözleşmeler: `VST_Contracts::docs()`, `VST_Contract_Templates::get()` | Eklenti | Taşıma aracı PivoXML'in sahip olduğu sözleşme sayfalarını atlar (10. bölüm). |
| Satıcı bilgisi `vst_settings['seller']` | Eklenti ayarı | Temanın "Mağaza bilgileri" boşsa buradan okunur (footer, `[pm_bilgi]`). |

## 3. Kancalar ve öncelikler (tema bunlara güvenir)

Ürün sayfası özet alanı `woocommerce_single_product_summary`:

| Öncelik | Ne | Not |
|---|---|---|
| 5 / 10 | Başlık, fiyat (Woo) | Fiyat `woocommerce_get_price_html` filtresiyle tema tarafından yeniden biçimlenir (%-indirim etiketi + üstü çizili yasal referans). Bu filtreyi **daha yüksek öncelikte ezmeyin.** |
| 6 / 7 | Tema: puan, marka satırı | |
| 11 | PivoXML ücretsiz kargo rozeti (`VST_Free_Shipping::badge`) | |
| 12 / 13 / 14 / 16 | Tema: "Üye ol" kutusu + fiyat notları, kampanya notu, ödeme satırı, satış sayısı | |
| 20 / 22 | Kısa açıklama (Woo), tema: uyumlu modeller | |
| 25 | PivoXML tahmini teslimat (`delivery->auto_render`) | Tükenmiş üründe ve **teslimat kutusu çizilen** üründe (0.2.32) tema bu kancayı o istekte kaldırır (24'te). |
| 26 / 28 | Tema: kesim saati sayacı, stok | Teslimat kutusu çizilen üründe sayaç basılmaz. |
| 30 | Sepete ekle formu (Woo) | Adet kutusu `woocommerce_quantity_input_args` ile; **min = step** kuralı. |
| 31 | Tema: tükendi formu / **teslimat kutusu** (0.2.32) | İkisi aynı üründe hiç birlikte çıkmaz. |
| 32 / 33 / 34 | Tema: eylemler, uyumlu ürünler (`_pm_related`), toplu alım | |
| 35 / 38 | PivoXML "Yapay zekâya sor", WhatsApp kartı | |
| 39 | PivoXML yetkili satıcı kartı | Tema eklentinin 36'daki `auto_render`'ını 39'a (WhatsApp'ın altına) taşır. Öncelik/metot adı değişirse bize haber verin. |
| 40 / 45 | Alt bilgi (Woo `single_meta`), tema: güven kutuları | |

**Ürün özeti sırası (0.2.32, `product.summary_order`).** Mağaza sahibi yukarıdaki TEMA ve WooCommerce bileşenlerinin sırasını
panelden değiştirebilir (anahtarlar `Pivomart\SummaryOrder::PARTS`). Kural: listedeki bileşenler kendi varsayılan önceliklerinin
kümesini yeni sırayla paylaşır (kullanılan öncelik "yuvaları" aynı kalır); listede olmayan bileşen varsayılan önceliğinde kalır;
boş liste = yukarıdaki tablo aynen. **Eklenti kancalarının (11, 25, 35, 38, 39 ve tema dışı her şey) önceliği hiç değişmez** —
bulundukları yuva arasında kalırlar. Taşıma ürün içeriği basılmadan hemen önce (`woocommerce_before_single_product`, 99) yapılır
ve yalnız varsayılan önceliğinde duran geri çağırım taşınır: init'te kaldırılmış ya da başkasınca taşınmış bir bileşene dokunulmaz.
**Göster/gizle (0.2.36, `product.summary_hidden`):** aynı anda gizli bileşenin geri çağırımı bulunduğu öncelikten kaldırılır
(yuva boş kalır, eklenti kancaları yine değişmez). Ad, fiyat ve Sepete ekle gizlenemez; ayrıntı 9. bölümde.
Eklenti bu bileşenlerin önceliğine **dayanmasın**; kendi kartını sabit öncelikte basmaya devam etsin.

`woocommerce_after_single_product_summary`: 6 birlikte alınanlar, 8 alternatifler, 10 sekmeler, 20 benzer ürünler,
25 son bakılanlar (tema). Woo'nun `upsell_display` (15) ve `output_related_products` (20) kancaları tema tarafından
kaldırılır; eklenti bunları geri eklemesin.

## 4. Sepet / Store API uyumu

- En az adet ve artış **yalnız** `woocommerce_quantity_input_args` (min_value, step) ile verilsin. Tema bu değeri
  Store API'ye (`woocommerce_store_api_product_quantity_minimum`) aktarır; çekmecede "+" bu adımla artar.
- Adet doğrulaması `woocommerce_add_to_cart_validation` ve `woocommerce_update_cart_validation` ile yapılsın;
  hata mesajı `wc_add_notice(..., 'error')` ile verilsin. Store API bu hatayı müşteriye iletir.
- Paket fiyatı/indirimi `woocommerce_before_calculate_totals` içinde uygulanıyorsa **öncelik 20 veya altında**
  kalsın. Tema kampanya hediyelerini 30'da ekler, negatif ücretleri (`woocommerce_cart_calculate_fees`) hesaplar.
- Sepet satırına özel veri eklenecekse `woocommerce_add_cart_item_data` kullanılsın; `pm_gift` anahtarı temaya aittir.

## 5. Fiyat ve indirim (yasal — Ticaret Bakanlığı / 30 gün kuralı)

- Tema, üstü çizili fiyatı **indirimden önceki son 30 günün en düşük fiyatı** olarak gösterir ve bunu
  `wp_pm_price_history` tablosuna kaydettiği değişikliklerden kanıtlar. Kanıt yoksa indirim gösterilmez.
- Bu yüzden: `_regular_price` / `_sale_price` / `_price` değişiklikleri **`WC_Product::set_*()` + `save()`** veya
  `update_post_meta` ile yapılsın (ham SQL değil).
- Sadece indirim göstermek için `_regular_price`'ı yapay olarak yükseltmeyin; tema bunu zaten "indirim" saymaz
  ama yönetmelik açısından risklidir.
- Toplu güncelleme sonrası `wc_delete_product_transients( $id )` çağrılsın.

### Stok güncellemesi

- Stok adedi/durumu **`wc_update_product_stock()`** ya da `WC_Product::set_stock_quantity()` /
  `set_stock_status()` + `save()` ile yazılsın. Tema "Stoğa girince haber ver" e-postalarını
  `woocommerce_product_set_stock_status` kancasıyla tetikler; ham SQL ile yazılan stok bu e-postaları **göndermez**.
- Stok takibi açık üründe yalnız durumu `instock` yapmak yetmez: Woo, adet ≤ 0 ise durumu kayıtta yeniden
  `outofstock` yapar. Adet de güncellenmeli.

## 6. Hız (PageSpeed ≥ 95)

- Ön yüz varlıkları yalnız gerektiği sayfada kuyruklansın (canlı alışveriş, growth, fiyat sor vb. — ayrıntı aşağıda).
- `<head>` içine senkron script basmayın; tema script'leri alta taşır, `vst-live-design` ve `vst-live`
  stillerini eşzamansız yükler. Yeni bir stil eklenirse `pm_async_styles` filtresine eklenebilir.
- jQuery'ye bağımlı yeni ön yüz kodu yazmayın (tema jQuery'siz çalışır; Woo'nun gerekli sayfaları hariç).
- Görsel URL'si yazarken WordPress ek-dosya (attachment) olarak içe alın; tema `medium`/`large` alt boyutlarını
  kırpmadan ve WebP olarak kullanır.

## 7. Ölçüm (Google)

Tema GTM olmadan GA4 + Google Ads gelişmiş dönüşümleri + İzin Modu v2'yi kendisi kurar
(view_item, add_to_cart, begin_checkout, purchase — sipariş başına bir kez, `_pm_gt_sent`).
- Eklenti **gtag/dataLayer e-ticaret olayı basmasın** (çift sayım).
- GTM4WP, tema ölçümü canlıda doğrulandıktan sonra kapatılacak; o zamana kadar ikisi birlikte açılmayacak.

## 8. Kampanyalar ile birlikte çalışma

Tema kendi kampanya motoruna sahiptir (`pm_campaign`: X al Y öde, X TL üzeri indirim/hediye, ürün indirimi,
gün/saat kısıtı). PivoXML'in "Çok Al Az Öde" (`_vst_bundle`) ve "Ücretsiz Kargo" verileri ayrı kalır; tema bunları
`/kampanyalar/` sayfasında kart olarak gösterir. Eklenti aynı sepete ayrıca kampanya indirimi uygulayacaksa önce
bizimle konuşun (üst üste binme kuralları).

## 9. Sürüm ve canlı durum

### 0.2.46 (03.12.2026) — blog yazısı: sağ kenar çubuğu + ürün kartı
Yazı sayfasının sağında kenar çubuğu: kategoriler (yazı sayılı) ve son 5 yazı (küçük görselli); altına WP "Blog Kenar Çubuğu" widget alanı.
Ayar `blog.single_sidebar` (`right` varsayılan | `none`); mobilde/tablette çubuk yazının altına iner. "Metin genişliğinde" öne çıkan görsel
kenar çubuğu açıkken ana sütuna girer. PivoXML'in blog yazısına yazdığı ürün kartı (`.pm-blog-product`: ana görsel + ad + kısa açıklama +
"Ürünü İncele" düğmesi) temanın renkleriyle çizilir (kart satır içi stilli olduğundan eski sürümde de düzgün görünür).

### 0.2.45 (30.11.2026) — ACİL: 0.2.44 ürün sayfası çökmesi düzeltildi
0.2.44'te yeni `inc/core/Bulk.php` tema açılışında yüklenmiyordu (`inc/bootstrap.php` listesi) → ürün sayfası "Class Pivomart\Bulk not found"
hatasıyla açılmıyordu. Liste düzeltildi; `pm_part_bulk` sınıf yoksa sessizce atlar; yeni test her `inc/core` dosyasının yüklendiğini denetler.

### 0.2.44 (30.11.2026) — ürün bazında "Toplu & Kurumsal Sipariş" kartı
Yeni ürün meta'sı `_pm_bulk` (JSON: `mode` default|show|hide, `label`, `text`, `url`, `minQty`, `wa`). PivoXML ürün detayı >
"Toplu & Kurumsal Sipariş" sekmesinden yazılır. default = site ayarı (`product.show_bulk` / `product.bulk`); show = site kapalı olsa
da bu üründe görünür; hide = bu üründe gizli. Boş başlık/adres site ayarına, adres de yoksa WhatsApp'a düşer (`wa` = bu ürüne özel
hazır mesaj; `{urun}` `{kod}` `{adet}`). `minQty` ve `text` başlığın altında küçük satır olarak görünür. Saf kural `inc/core/Bulk.php`.

### 0.2.43 (30.11.2026) — sepet önerilerinde öne çıkan ürünler
Yeni ayar `cart.featured` (alan türü `products`: sıralı Woo ürün kimlikleri). PivoXML paneli Site > Tasarım > Pivomart >
Sepet ve ödeme'de sitede yayındaki kartlardan seçilir/sıralanır. Sağdan açılan sepette ve sepet sayfasında önce bu ürünler
(görünür + satın alınabilir + stokta + sepette değil) gelir; ücretsiz kargoya kalan tutarı tamamlayan fiyattakiler öne alınır
(otomatik önerilerle aynı pencere: kalan/1,18 … kalan×2,2), boş kalan yerleri otomatik öneriler doldurur. Saf kural
`inc/core/CartSuggest.php`. Başka siteden yedek içe aktarılırken liste taşınmaz (kimlikler siteye özgü).

### 0.2.42 (23.11.2026) — renk seçeneklerinde ürün görseli kırpılmaz
Ürün sayfasındaki renk kutucukları artık kare kırpılmış küçük resmi değil, oranı korunan görseli kullanır; dikey
ürünlerin (hesap makinesi vb.) tamamı kutuya sığar.

### 0.2.41 (07.11.2026) — robots.txt önbelleğe alınmaz

- LiteSpeed `robots.txt`'yi artık önbelleklemez; güncellemeden önce kalmış eski kayıt ilk web isteğinde bir kez temizlenir (`pm_robots_nocache`). Kural değişiklikleri botlara gecikmeden ulaşır.

### 0.2.40 (07.11.2026) — filtre adresleri robots.txt ile taramaya kapalı

- `robots.txt`: marka, öznitelik, fiyat, stok, sıralama ve görünüm parametreli adresler taranmaz (`Seo::ROBOTS_DISALLOW`). Ürün, kategori ve sayfalama adresleri açık; ziyaretçi filtreleri aynı çalışır.
- Neden: botlar sınırsız filtre kombinasyonu geziyordu (Lider'de isteklerin %92'si); önbellek diski doldurdu, veritabanı ve güncellemeler hata verdi.

### 0.2.39 (07.11.2026) — kalabalık ayar sekmelerinde alt bölümler

- Panelde **Ürün sayfası** (Galeri ve video / Ürün özeti / Satın alma / Teslimat ve güven / İlgili ürünler) ve **Ürün kartı ve liste**
  (Kart görünümü / Kart bilgileri / Rozetler / Kategori sayfası) alt bölümlere ayrıldı. Yalnız görünüm: ayar adları ve değerleri değişmedi.
- Bölümler `Pivomart\SettingGroups`; alan şemada `group` taşır. "Varsayılana dön" alt bölümlü sekmede yalnız açık bölümü döndürür.
- PivoXML Site > Tasarım aynı bölümleri çizer: eklenti ≥0.73.0 gerekir (`group`'u geçirir); eski tema/eklentide sekme düz listelenir.

### 0.2.38 (04.11.2026) — renk seçenekleri (otomatik), alternatifler stok/tükendi ayrı ayar

- **Renk seçenekleri**: aynı ürünün diğer renkleri ürün özetinde kutucuk olarak (Trendyol/Hepsiburada gibi; her renk kendi ürün
  sayfasıdır, WooCommerce değişkenli ürün DEĞİL). Aileler ADDAN otomatik: saf kural `Pivomart\ColorVariants` — adlar TEK renk
  ifadesi dışında kelimesi kelimesine aynı (tonlu "Açık Mavi", iki kelimeli "Fıstık Yeşili", bileşik "Siyah-Kırmızı"), marka aynı
  (`_vst_brand` → `product_brand`), en az bir ortak kategori, renk dışında ≥2 kelime; aynı renkten iki ürün → o renk atılır; iki
  aileye düşen ürün hiçbirine girmez; "Beyaz Tahta", "Yeşil Çay", "Siyah Beyaz" renk sayılmaz. Tablo `pm_color_variants`
  (`pm_db_version` 6); ürün eklenince/değişince 3 dk sonra tek iş + günde bir yeniden hesap (`pm_color_variants_rebuild`, Lider
  kataloğu 23 bin üründe ~0,25 sn, 636 aile), ailesi değişen ürünlerin LiteSpeed önbelleği temizlenir.
- **PivoXML elle grupları** (öncelikli; `ColorVariants::resolve`): ürün metaları `_pm_color_group` (grup kimliği | `none` = eşleştirmeye
  katma), `_pm_color` (görünen renk adı), `_pm_color_hex` (isteğe bağlı kutucuk rengi #rrggbb). Aynı gruptaki ≥2 yayındaki ürün elle aile
  olur; elle grubu olan (eşi bu sitede olmasa da) ürün otomatiğe GİRMEZ; boş değer = meta yok = otomatik. Tablo sütunu `hex` (db 7).
- Ayarlar (Ürün sayfası; PivoXML Site > Tasarım > Pivomart formunda kendiliğinden): `product.show_colors` (açık), `product.color_style`
  photo | photo_round | photo_name | dot | name (renk noktası `ColorVariants::swatch`; bilinmeyen renk adıyla gösterilir). Özet sırası
  anahtarı `colors` (yuva 15; sıralanır/gizlenir). Tükenmiş renk soluk + çapraz çizgi, yine tıklanır.
- Stoktayken kutucukta görünen renkler "Bu ürünün alternatifleri" listesinde tekrar edilmez (tükendiğinde kurtarma listesinde kalır).
- **Alternatifler**: `product.show_alternatives` artık yalnız ürün stoktayken; yeni `product.show_alternatives_oos` tükendiğinde çıkan
  "Stokta olan alternatifler" kutusu (+ "haber ver" kutusundaki alternatiflere git bağlantısı).

### 0.2.37 (04.11.2026) — bildirim aboneleri panelde, hedefli bildirim

- Bildirim aboneliği, ziyaretçi **alışveriş analizine de onay verdiyse** eklentinin Canlı Alışveriş oturumuna bağlanır
  (`pm_push_subs.session_id`, `last_seen`; filtre `pm_push_session`: null = bilgi yok/eski bağ kalır, '' = onay yok → bağ kopar,
  64 hex = oturum). Onaysız abonelik anonim kalır. Abone her ziyarette yeniden kaydolduğu için bağ ve son ziyaret tazelenir
  (hız sınırı yalnız YENİ abonelikte sayılır). Tablo sürümü `pm_db_version` 5.
- Hedefli gönderim: `pm_push_create( [ 'targets' => [abone id…], 'source' => 'panel'|'cart' ] )` → `audience = 'list'`,
  `pm_push_msgs.targets` (virgüllü id) + `source`. Hedef listesi verilip boşsa bildirim OLUŞMAZ (herkese gitmesin). `pm_push_ids()`.
- PivoXML panel: Site > Bildirimler (eklenti ≥0.72.0 `/push*`): abone listesi (gezilen ürünler, sepet, sipariş), gruba / seçili
  abonelere gönderim, otomatik sepet hatırlatma (eklenti WP-Cron 15 dk; oturum başına bir kez, abone başına günde en çok bir).
  WP yönetimindeki "Bildirim gönder" ekranı aynen çalışır (geçmişte "Seçili aboneler").

### 0.2.36 (04.11.2026) — ürün özetinde bileşen göster/gizle

- "Ürün özeti sırası" listesinde her satıra **Göster** anahtarı (tema paneli ve PivoXML Site > Tasarım > Pivomart). Kapatılan
  bileşen ürün sayfasında hiç basılmaz; yuvası boş kalır, eklenti kartları (11, 25, 35, 38, 39) yerinde durur.
- Veri: yeni ayar `product.summary_hidden` (yeni alan türü `checks`: seçenek değerlerinden tekrarsız liste; boş = hepsi görünür).
  `product.summary_order` DEĞİŞMEDİ — eski kayıtlı sıralar aynen çalışır. Saf kural `Pivomart\SummaryOrder::clean_hidden`.
- **Ürün adı, fiyat ve Sepete ekle formu gizlenemez** (`SummaryOrder::LOCKED`; Google Merchant açılış sayfasında ad + fiyat +
  satın alma yolu ister). `checks` alanının seçenekleri bunları içermez → `Schema::sanitize` atar; panelde "Her zaman görünür".
- Kendi ayrı ayarı olan bileşenlerde (`product.show_*`, `product.member_box`, `product.delivery_box`, `product.rating`,
  `product.payment_line` … — `SummaryOrder::ALSO`) **ikisi de açık olmalı**: gizle listesi ek bir kapıdır, o ayarı değiştirmez;
  satır etiketi "ayrıca «…» ayarı açık olmalı" notunu taşır. Teslimat kutusu gizlenirse kutu kapalı sayılır (`pm_dbox_active`):
  PivoXML'in "X iş günü içinde kargoda" satırı ve kesim sayacı geri gelir.
- PivoXML paneli eşleşmeyi yol adından kurar: `order` türündeki `X_order` alanının eşi `checks` türündeki `X_hidden` (eklentinin
  şema çıktısı ek anahtar taşımaz). Eşi olan `checks` alanı kendi satırında çizilmez. Eski PivoXML paneli alanı düz metin olarak
  gösterir; virgüllü metin de geçerli değerdir.

### 0.2.35 (04.11.2026) — kategori slider'ı, görsel için ürün, rahat düzen düzenleyici

- Kategori vitrini (`category-showcase`) yeni görünüm **"Slider (kaydırmalı)"**: CSS scroll-snap + küçük betik (jQuery/kütüphane
  yok). Ayarlar (yalnız slider seçiliyken, Görünüm sekmesinde): öğe görünümü yuvarlak/kutu, görünür öğe masaüstü/tablet/telefon,
  otomatik geçiş + süre (sn), oklar (tablet ve masaüstü), noktalar, döngü. Otomatik geçiş fare üzerinde/odakta/ekran dışında
  duraklar, `prefers-reduced-motion`'da kapalı, durdur/başlat düğmesi var; ← → tuşları. Eski görünümler (Yuvarlak/Kutu/Etiket)
  ve kayıtlı düzenler aynen çalışır. Metinler `cmp_cs_*` (Metinler sekmesinde).
- Elle seçilen kategori satırına **"Görsel için ürün"** (yeni alan türü `product`: tek ürün kimliği; `Schema` + Yedekle/taşı'da
  SKU ile eşlenir). Görsel önceliği: satırın görseli/ikonu > kategorinin kendi görseli > seçilen ürünün fotoğrafı > (eski) otomatik ilk ürün.
  Ürün silinmiş/yayından kalkmışsa otomatiğe düşer (vitrin önbelleği en çok 1 saat). PivoXML Mağaza Kurucu bu alanı yazmaz/çizmez.
- Düzen düzenleyici (WordPress → Pivomart → Anasayfa/Footer düzeni): ayar paneli geniş (~%46, en az 560 px; "Paneli genişlet"
  ile ~%62; dar ekranda 640 px çekmece, telefonda tam ekran), kısa alanlar iki sütun. Tekrarlanan satırlar (slayt, kategori, SSS…)
  akordeon: varsayılan kapalı, özet başlık ("Kategori 2: Kalemler"), açık olan vurgulu, "Hepsini aç/kapat", satır çoğalt;
  zengin metin editörü kapanan satırda state'e yazılıp kaldırılır. Bileşen alanında `"variants": [...]` (yalnız o görünümlerde
  geçerli alan) ve tekrarlayıcıda `"row": "Slayt"` (satır adı) desteklenir.

### 0.2.34 (03.11.2026) — tüm metinler PivoXML panelinde

- `inc/texts/*.php` kaydındaki TÜM metinler ayar şemasında "Metinler" sekmesi (`texts_all`, `pm_admin_schema` süzgeci, öncelik 99)
  olarak da yer alır → PivoXML paneli (Site > Tasarım > Pivomart) bunları da düzenler; yeni özellik metin eklediğinde panelde
  kendiliğinden çıkar. Başka sekmede zaten olan metin tekrarlanmaz; alan boşken varsayılan metin ipucu olarak görünür.
  Temanın kendi menüsünde bu sekme yok (WordPress'te Pivomart → Metinler sayfası aynen).

### 0.2.33 (03.11.2026) — düzeltmeler

- Galeri: 0.2.31'de kök öğenin `style` özniteliği bozulmuştu (`style=""--pm-gal-max…`) → "Galeri en fazla genişlik" ve
  "boşluk" ayarları uygulanmıyor, galeri 600 px'te kalıyordu. Düzeltildi. "Küçük resimler solda" ve "Solda büyük küçük resimler"
  tek fotoğraflı üründe görseli küçük resim sütununa sıkıştırıyordu → sütun düzeni yalnız küçük resim varken (`has-side`).
- Teslimat kutusu: kargo logosu 90×40 px (mobil 80×36); adres seçimi açılır pencerede (`<dialog>`, mobilde alttan).
- "Teslimat ve iade" sekmesi biçimli metin (`richtext`; tema paneli WordPress editörü, PivoXML panelinde zengin editör).
  Yer tutucular blok (p/li/h2-h4) başına doldurulur, bilgisi eksik blok atılır (`Facts::fill_html`); eski düz metin aynen çalışır.
- Kategori sayfasında her zaman ürünler (WooCommerce "Görüntüleme türü" alt kategori kutuları basmıyor); ayar
  `archive.subcat_tiles` açılırsa WooCommerce ayarına döner.
- Karşılaştır ayar etiketleri: kart/ürün sayfası düğmeleri yalnız Mağaza modu → "Ürün karşılaştırma" (ana anahtar) açıkken görünür.

### 0.2.32 (03.11.2026) — teslimat kutusu, ürün özeti sırası

- **Teslimat kutusu** (`product.delivery_box`, varsayılan KAPALI; Ürün sayfası ayarları): Sepete Ekle'nin altında (öncelik 31)
  "**1 sa 52 dk** içinde sipariş verirsen tahmini **bugün** kargoda" / "Tahmini **Perşembe, 6 Kasım** kapında" (ya da "**6-7 Kasım** arası")
  / "Teslimat adresi: **Şişli, İstanbul** ›" (adres yoksa "Adresini seç…" → aranabilir 81 il listesi + "Konumumu kullan").
  Açıkken ve kutu çizilen üründe PivoXML'in "X iş günü içinde kargoda" satırı (`VST_Delivery`, 25) ve kesim saati sayacı gizlenir;
  stokta olmayan / ön siparişli / mağazadan uzun hazırlık süreli (`_vt_delivery_days` > `hazirlik_gunu`) üründe kutu YOK, o üründe
  eski satırlar aynen kalır. Kapalıyken sayfa 0.2.31 ile birebir aynı.
  - Hesap: hazırlık = `max(hazirlik_gunu, _vt_delivery_days)` iş günü (`pm_product_lead_days`, değişmedi), kesim saati Facts
    `kesim_saati`; kesim saati yoksa sayım ertesi çıkış gününden başlar. Kargo çıkışı Pzt-Cum (`product.dbox.saturday` ile Cmt),
    teslimat Pzt-Cmt (`product.dbox.deliver_sat`), pazar hiç. Resmi tatiller + Ramazan/Kurban bayramları ve arifeleri + 28 Ekim
    (yarım günler tam kapalı sayılır) 2026-2030 gömülü (`Pivomart\Delivery::RELIGIOUS`, kaynak Diyanet "Resmi Tatil Günleri" tabloları);
    mağaza ek kapalı gün girer (`product.dbox.closed`, satır başına YYYY-AA-GG). Yol süresi: gönderim ili (`product.dbox.origin`;
    boşsa Mağaza bilgileri adresindeki il) → alıcı ili: aynı il / aynı bölge / diğer / Doğu-Güneydoğu (`product.dbox.{same,region,other,far}_{min,max}`,
    varsayılan 1-1, 1-2, 2-3, 3-4 gün).
  - Hesap tarayıcıda yeniden yapılır (önbellekli sayfada saat doğru kalır; Türkiye UTC+3). PHP (`inc/core/Delivery.php`) ve JS
    (`components/product-body/delivery.js`) aynı test vakalarıyla doğrulanır (`tests/unit/fixtures/delivery-cases.json`).
  - Alıcı ili: üyenin kayıtlı teslimat (yoksa fatura) adresindeki il/ilçe (WooCommerce `TRnn` il kodu); misafirde localStorage
    `pm_dbox_il`. "Konumumu kullan" konum iznini yalnız düğmeye basınca ister; konum tarayıcıda 81 il merkezinden en yakın ile
    çevrilir, hiçbir sunucuya/servise gitmez (KVKK). Kargo firması logosu/adı yalnız ayardan (`product.dbox.logo`, `product.dbox.carrier`).
  - Metinler `dbox_*` (Metinler → "Teslimat kutusu"; boş bırakılan satır gizlenir). Ek dosya yüklenmez: ürün sayfası paketine
    ~6 KB JS + ~2,6 KB CSS (sıkıştırmasız), kutu açıkken sayfaya ~3 KB JSON.
- **Ürün özeti sırası** (`product.summary_order`, yeni alan türü `order`): sağ sütundaki tema/WooCommerce bileşenlerinin sırası
  panelden (tema paneli ve PivoXML Site > Tasarım > Pivomart) yukarı/aşağı oklarla değişir; boş = bugünkü sıra. Kurallar 3. bölümde.
  PivoXML paneli `order` alanını çizer (`PivomartCard.tsx`), kayıt `PUT /pivomart/settings` → temanın `Schema::sanitize`'ı
  (bilinmeyen anahtar atılır).

### 0.2.31 (03.11.2026) — yeni galeri tasarımları, video yerleşimi, üyelik kampanyaları

- Ürün sayfası → Galeri: iki yeni tasarım — **İkili ızgara** (`grid-2`: masaüstünde tüm görseller iki sütunda eşit kutular) ve
  **Solda büyük küçük resimler** (`side`: 112 px küçük resimler, 4'ten fazlasında aşağı ok, açık gri sahne, oklar sağ altta).
  Mobilde ikisi de kaydırmalı galeri.
- **Galeride ürün videoları** (`product.video_place`): `button` (varsayılan, köşede "Videoyu İzle"), `thumbs` (küçük resimlerin
  sonunda video kutusu + "N video"; ızgara tasarımlarında `slide` gibi davranır), `slide` (videolar görsellerin arasında,
  kapağa tıklayınca galeride oynar; tam ekran yalnız görsellerde gezinir). `_pm_videos` artık galeri kökünde `data-pm-videos`.
- **Kampanyalar → iki yeni tür:** `first_order` "Üye ol, ilk siparişine özel indirim" (% ya da ₺; yalnız giriş yapmış ve daha önce
  hazırlanan/tamamlanan/bekleyen siparişi — hesapta ya da aynı e-postayla misafir — olmayan üyeye, sepette "Kampanya: …" satırı) ve
  `signup_coupon` "Üye ol, hediye kupon kazan" (WooCommerce hesap açılışında — Hesabım kaydı ya da ödemede hesap — kişiye özel
  `HOSGELDIN-XXXXXX` kuponu: tek kullanımlık, yalnız o e-posta, en az sepet, geçerlilik günü `_pmc_valid_days`; e-postayla gider,
  Hesabım panosunda "Kuponlarınız"). Ürün özetinde "Üye ol" kutusu (`product.member_box`, öncelik 12; başlık kampanya adı),
  sepet/ödemede misafire not. Mağazada üyelik kapalıysa duyurulmaz. Metinler `member_*`, `acc_dash_coupons`, `pd_video_count`.

### 0.2.30 (03.11.2026) — benzer ürünler en özel kategoriden

- "Benzer ürünler" önce ürünün EN ÖZEL kategorilerinden seçilir (ürünün başka bir kategorisinin üst kategorisi olanlar sonraya kalır);
  yetmezse WooCommerce'in genel benzerleri (üst kategori + etiket) tamamlar. Ürün geniş bir üst kategoriye de bağlıyken (ör. laminasyon
  makinesi + "Ciltleme Ürünleri") o kategorinin çok satanları (yaka askı ipi) artık öne çıkmaz. Sıra ayarı (`product.related_order`)
  her kademede ayrı uygulanır. Kod: `Pivomart\Related` (`inc/core/Related.php`), `pm_related_ids` (`inc/woo/single.php`).

### 0.2.29 (03.11.2026) — ürün videoları galerisi

- Üründe birden çok video varsa (`_pm_videos`) ürün açıklamasının altında **"Ürün videoları"** galerisi çıkar: küçük resim ızgarası
  (YouTube kapağı / dosya videosunun karesi + süresi), tıklayınca izleme penceresi. Açıklama boşsa galeri kendi sekmesinde
  ("Ürün videoları"). Görseldeki "Videoyu İzle" aynen kalır.
- Ayar: Ürün sayfası > `product.video_gallery` — `multi` (varsayılan, 2+ video) / `always` (tek videoda da) / `off`.
  Metinler: `pd_videos`, `pd_video_play`. Kod: `Videos::show_gallery`, `Videos::thumb`, `parts/video-gallery.php`.
- Uzun açıklamadaki "Devamını oku" düğmesi artık galeriden önce durur.

### 0.2.28 (03.11.2026) — ürün videoları

- Ürüne PivoXML'den video eklenmişse (`_pm_videos`, 2. bölüm) ürün görselinin sağ altında "Videoyu İzle" butonu çıkar; tıklayınca
  video açılır pencerede oynar (YouTube: youtube-nocookie; dosya: `<video playsinline>`). Oynatıcı yalnız tıklanınca kurulur, pencere
  kapanınca durur. Butonun varlığında görsel sayacı sol alta geçer. Metin: `pd_watch_video` ("Videoyu İzle"), `a11y_video_n`.
- Video eklenmemiş ürünlerde görünür değişiklik yok.

### 0.2.27 (03.11.2026) — alt tema uzantı noktaları

- `pm_asset_files` filtresi (`Assets::paths`): alt tema CSS/JS'ini sayfa başına tek pakete ekler.
- `pm_admin_schema` filtresi: alt tema Pivomart ayar paneline kendi sekmesini ekler (kayıt/temizleme aynı şemadan).
- `pm_default_settings` filtresi (`Settings::defaults`): alt temanın ayar varsayılanları.
- Ön yüzde koda gömülü Türkçe metinler (galeri/kart/arşiv ekran okuyucu etiketleri, popup hataları, benzer ürün okları) metin
  sistemine taşındı (`a11y_*`, mevcut `cmp_prev/next`, `pd_wish`, `priv_close`, `nl_err_*`, `js_error`) — çok dilli siteler için.
- Türkçe sitede görünür değişiklik yok. İlk kullanan: PivoAffiliate alt teması.

### 0.2.26 (01.11.2026) — fiyatı düştü: kaçtan kaça

- Normal fiyatı düşen (indirimde olmayan) üründe ürün sayfasında fiyatın altında "345,20₺'dan 316,70₺'ya düştü (28,50₺)" +
  "Önceki fiyat: son 30 günün en düşük fiyatı". Önceki fiyat = rozetin dayandığı rakam (`Pricing::prior_lowest_30d`, Haksız
  Ticari Uygulamalar Yönetmeliği). İndirimdeki üründe gösterilmez (üstü çizili fiyat zaten var). `pm_price_drop_ref()`.
- Kart rozeti "Fiyatı düştü %{oran}" (yer tutucusuz özel metin olduğu gibi kalır). Metinler: `price_drop_line`
  (`{onceki}`, `{simdi}`, `{fark}`, `{den}`/`{ye}` = para birimine göre ek — `Pricing::suffixes`), `price_drop_note`.

### 0.2.25 (01.11.2026) — mobil logo

- `brand.logo_mobile` + `brand.logo_mobile_width` (Marka ve renkler): telefon başlığı ve menü çekmecesi bu logoyu kullanır (boş = masaüstü
  logosu). `pm_logo( $class, $lazy, $mobile )`. PivoXML Mağaza Kurucu paketle yazar (`@img:logo_mobile`).

### 0.2.24 (01.11.2026) — PivoXML Mağaza Kurucu altyapısı + dahili SEO

- **Kurucu paketi** (`inc/package.php`, saf yardımcı `inc/core/Package.php`): `pm_apply_package( $pkg, $dry )` ayar + metin + düzen
  (`home`, `footer`, `page:@<slug>`) + menü (konum) + site kimliği (ad/slogan/simge) + görselleri (`images{ref:url}`, `@img:<ref>`) tek
  seferde kurar. Önce tamamı doğrulanır (bilinmeyen yol, geçersiz seçim/renk, gizli alan, kayıtsız menü konumu, tanınmayan bileşen →
  hata, hiçbir şey yazılmaz). Başvurular: `@cat:/@brand:/@tag:<slug>`, `@sku:<sku>`, `@pageid:<slug>`, `@catlink:/@brandlink:/@pagelink:/
  @listlink:<slug>`; demo yer tutucuları (`@cat1`, `@topcats:N`, `@page:`) da çözülür. Bulunamayan başvuru `missing`'e yazılır; çözülemeyen
  kategori/ürün kaynağı çok satanlara döner. Eklenti ≥0.69.0: `POST /velocity/v1/pivomart/apply {package, dry}`, `GET /pivomart/presets`
  (şablonlar + bileşen kataloğu + menü konumları), `POST /pivomart/preview` (bakım modunu aşan süreli bağlantı); `/status.pivomart.builder`.
- **Dahili SEO** (`inc/seo.php`, `inc/core/Seo.php`): başlık (`_pm_seo_title`), meta açıklama (`_pm_seo_desc` → kısa açıklama/özet/terim
  açıklaması/liste metni/slogan), `noindex` (`_pm_seo_noindex`, aramada da), arşiv canonical, Open Graph/Twitter, anasayfada Organization
  JSON-LD. Post ve term meta. Rank Math / SeoPress / Yoast / AIOSEO etkinse hiçbir şey basılmaz. Eklentinin `/seo-meta` ucu bu alanlara
  `pivomart` arka ucuyla yazar.
- **Bakım önizlemesi**: `pm_preview_token_new()` + `?pm_preview=<belirteç>` (özeti saklanır, 1 sa; çerez SameSite=None) bakım sayfasını aşar.
- Paket görselleri sitedeki ek kimliğiyle de verilebilir (`images{ref: <id>}`; PivoXML AI görselleri siteye zaten yüklenir).
- Düzeltme: silinmiş menüyü gösteren konum (`wp_get_nav_menu_items` false) menü ağacında uyarı veriyordu (`inc/core/Menu.php`).

### Teslim (01.11.2026) — 0.2.23 + Pivomart Child 1.0.0

Tema bu sürümle PivoXML ekibine devredildi. Lider'de canlı olan kod = depo `HEAD` (commit `bbf68ec`).

**Alt tema (Pivomart Child 1.0.0) — PivoXML'i ilgilendirir:**
- Lider'de etkin tema artık **`pivomart-child`**. `get_template()` = `pivomart`, `get_stylesheet()` =
  `pivomart-child`. Eklentide tema tespiti yapılıyorsa **`get_template()`** kullanılmalı (`get_stylesheet()` değil).
- `theme_mods` artık `theme_mods_pivomart-child` altında (menü konumları, logo, Ek CSS ilk etkinleştirmede ana
  temadan bir kez kopyalandı; bayrak `pmc_mods_copied`). Pivomart ayarları (`pm_settings`) değişmedi.
- Ana tema güncellemesi yine `wp-content/themes/pivomart/` klasörüne yüklenir; **child klasörüne dokunulmaz**
  (mağaza sahibi kendi kodunu oraya ekleyebilir). Child'ın `style.css`'i yalnız içinde gerçek CSS varsa yüklenir.

**Sipariş otomatik iptali (iş bölümü):**
- "Ödeme bekliyor" (pending): WooCommerce'in kendi `woocommerce_cancel_unpaid_orders` işi (Action Scheduler, saatlik;
  süre = WooCommerce → Envanter → Stok bekletme dakikası; Lider 60 dk). Tema karışmaz.
- "Beklemede" (on-hold) **havale** siparişleri: tema `pm_bacs_autocancel` (WP-Cron saatlik, `inc/woo/bacs.php`),
  ayar `cart.bacs_cancel_days` (Lider 3). Yalnız ayar açıldıktan sonra verilen (`pm_bacs_cancel_since`) ve havale
  bildirimi (`_pm_bacs_notice`) olmayan siparişler. PivoXML ayrıca on-hold iptali eklerse önce bunu kapatın
  (çift kural olmasın).

### 0.2.23 (31.10.2026) — satış sayımı eklenti durumlarını sayar
- "Son 30 günde N adet satıldı" (`pm_sales_30d`) artık **dışlama listesiyle** sayar: `pending, failed, cancelled,
  refunded, checkout-draft, on-hold, trash` dışındaki her durum satıştır. Böylece `wc-vst-shipped`,
  `wc-vst-production`, `wc-hezarfen-shipped` gibi eklenti durumları sayılır. **PivoXML yeni bir "ödenmemiş" durumu
  eklerse bize bildirin** (aksi halde satış sayılır).

### 0.2.22 (31.10.2026) — sepette ilgi mesajları
- Ayar `cart.pop` (varsayılan kapalı; Lider'de açık), eşikler `cart.pop_min` (3), `cart.pop_low` (10).
- Yalnız gerçek veri: isimsiz günlük sayaç tablosu `{prefix}pm_pop (product_id, day, adds, wishes)`; sepete ekleme
  `woocommerce_add_to_cart` kancasından, favori `POST /wp-json/pivomart/v1/pop/wish` ucundan sayılır (ziyaretçi başına
  pencere süresince bir kez). Satış = `pm_sales_30d`, stok = Woo stoğu. Mesajlar Store API'de
  `extensions.pivomart` (sepet çekmecesi) ve sepet satırında (`woocommerce_cart_item_price`).

### 0.2.21 (31.10.2026) — sepet çekmecesinde paket adımı
- Çekmece `pm_mini_cart_data` satırlarında `step` alanı (Woo `woocommerce_quantity_input_args` → PivoXML en az adet /
  adım). +/− artık her veri yolunda 12'nin katıyla gider (önceden 72→73 gönderip hata veriyordu).

### 0.2.20 (31.10.2026) — kart ve ürün sayfası göster/gizle + 4 yeni kart tasarımı
- Ayarlar `card.show_*` (kod, barkod, kısa açıklama, kategori, KDV, stok, kargo süresi, favori, karşılaştır),
  `card.cart_btn` (always | hover | off), `card.badge_*`, `title_lines`, `ratio`; ürün sayfası `product.show_*`,
  `product.act_*`. Varsayılanlar eski görünümle aynı.
- **Barkod** okuma sırası: `_vst_gtin` → Woo `global_unique_id` → `_barcode` / `_ean` / `_gtin`. PivoXML GTIN'i
  `_vst_gtin`'e yazmaya devam etmeli.
- Kart varyantları: centered, icons, slide, expand (mevcut: default, minimal, boxed, list).

### 0.2.19 (31.10.2026) — paketli ürün (en az adet) fiyat gösterimi
- Ayar **Mağaza → Fiyat gösterimleri** `shop.pack` = `off` | `unit` | `total`.
  - `unit` (**Lider'de açık**): kart ve ürün sayfasında adet fiyatı + "En az N adet · Sepete X eklenir" notu.
    JSON-LD ve Google beslemesi **adet fiyatıyla kalır** (mağaza sahibinin kararı).
  - `total`: kart/ürün sayfası/JSON-LD/besleme paket toplamı. Tema `vst_merchant_payload` süzgecinde fiyatı en az adetle
    çarpar ve başlığa "10'lu paket" ekler — **PivoXML aynı çarpmayı ayrıca yapmamalı** (çift çarpma olur).
  - "Çok Al Az Öde" (`_vst_bundle`) kademeli ürünler her modda hariç (adet fiyatıyla kalır).
- Ürün açıklama sekmeleri kart içinde; Kampanyalar sayfası ayarları (`camp_page`: bülten formu üst/alt/gizli, SEO
  başlığı ve açıklaması — SEOPress/Yoast/Rank Math süzgeçleriyle).

### 0.2.18 (31.10.2026) — tema ayarları paketi, header oluşturucu, karşılaştırma, bakım modu

Yeni panel bölümleri (Pivomart): **Header oluşturucu**, **Blog**, **Mağaza modu**, **Çerez yönetimi**, **Bakım modu**,
**Özel kod (CSS/JS)**. Mevcut sitelerin görünümü değişmez (hepsi varsayılan kapalı ya da eski davranışla aynı).

**PivoXML'i ilgilendirenler:**
- **İletişim formu alıcısı**: Mağaza bilgileri → "İletişim formu mesajlarının gideceği e-posta" doluysa tema
  `option_vst_settings` süzgeciyle `contact_email`'i o adres yapar (`VST_Contact::recipient`). Boşsa PivoXML ayarı.
- **Mağaza modu** (katalog / üye girişi olmadan fiyat yok): `woocommerce_get_price_html` (öncelik 200, "Fiyat Sorunuz"
  100'den sonra) ve `woocommerce_is_purchasable` = false. **JSON-LD/besleme fiyat göndermeye devam eder** — bu modlar
  açıkken PivoXML Merchant beslemesi durdurulmalı (ya da `vst_merchant_payload` ile ürünler çıkarılmalı); haber verin.
- **Müşteri puanı**: WooCommerce'in `woocommerce_template_single_rating` (10) ve `woocommerce_template_loop_rating` (5)
  kancaları kaldırıldı; yerine `pm_part_rating` (6) ve `pm_card_rating` (5) — panel ayarına göre (gösterme / yalnız
  değerlendirmesi olanda / her üründe). `aggregateRating` yine yalnız gerçek değerlendirmede (PivoXML).
- **Bakım modu**: ziyaretçiye 503 + Retry-After; REST, admin-ajax, `wc-api` ve sipariş tamamlandı sayfası etkilenmez
  (besleme ve ödeme bildirimleri çalışır).
- **Çerez izni** değerleri: `pm_consent` = `all` | `necessary` | `analytics` | `marketing` (önceden yalnız
  all/necessary). İzin Modu: analiz → `analytics_storage`, reklam → `ad_*`. `pm:consent` olayı
  `{ all, analytics, marketing, value }` taşır. PivoXML canlı alışveriş izni (`vst_live_consent`) ayrı kalır.

**Diğer:**
- Header oluşturucu: Settings `hb` = `{ active, headers[] }`, doğrulama `inc/core/HeaderBuilder.php`; etkin header
  masaüstünde `.pm-hdr`, mobilde `.pm-mhdr` içinde çizilir (aynı sınıflar → mega menü, hesap menüsü, sayaçlar çalışır).
  Yönetici önizlemesi `?pm_hb=<kimlik>`.
- Karşılaştırma: `localStorage pm_cmp`, `/karsilastir/?ids=…` (noindex), tablo öznitelikleri WooCommerce'ten.
- Düzen düzenleyicide **Görünüm sekmesi** artık içerik gösteriyor (CSS `hidden` hatası); düzenleyici CSS'i kendi dosya
  tarihiyle sürümlenir.
- Footer: telif satırı (`{yil}`, `{unvan}`, `{site}`), imza bağlantısı, ödeme görseli. Sepet: "Sepeti boşalt" aç/kapa,
  boş sepet metni, çekmece kargo çubuğu aç/kapa. Panelde eksik kalan eski ayarlar (duyuru bağlantısı, stok çubuğu)
  eklendi. Yeni alan türü `code` (yalnız `unfiltered_html` ham kaydeder).

### 0.2.17 (31.10.2026) — Google Merchant uyumu, güvenlik, arşiv filtreleri, CSS denetimi

Üç denetimin (Merchant, güvenlik, iki sitede 4 genişlikte otomatik CSS taraması) düzeltmeleri.

**Merchant — PivoXML'i doğrudan ilgilendirenler:**
- Tema `vst_merchant_payload` süzgecini kullanır (`inc/compat/pivoxml.php`). Besleme ve JSON-LD birlikte değişir:
  - `sale_price` doluysa ama sayfada üstü çizili fiyat gösterilmiyorsa (`pm_reference_price()` = null: 30 günlük en
    düşük fiyatla kanıtlanamayan indirim) → `price` = indirimli fiyat, `sale_price` = ''.
  - Gösteriliyorsa → `price` = sayfadaki üstü çizili referans fiyat (Woo normal fiyatı değil).
  - `price_valid_until` geçmiş bir tarihse (bitmiş indirim) → bugünden +1 yıl.
  - **Bu anahtarların adı/biçimi değişirse haber verin.** Eklentide `price_valid_until()` yalnız
    `is_on_sale()` ve gelecek tarihte `date_on_sale_to` kullanırsa temadaki düzeltme etkisiz kalır.
- Teslimat sekmesindeki "Siparişler {hazirlik_gunu} iş günü içinde kargoya verilir" satırı artık ürünün
  `_vt_delivery_days` değeri mağaza genelinden uzunsa onu yazar (aynı sayfada "3 iş günü" + "1 iş günü" çelişkisi).
  "Bugün kargoda" satırı ön sipariş/tedarikli ve uzun hazırlık süreli üründe gösterilmez.
- İndirim geri sayımı yalnız sayfada görünen (kanıtlı) indirimde; "Fiyatı düştü" rozeti 30 gün kuralıyla
  (kısa zam sonrası eski fiyata dönüş düşüş sayılmaz); "Çok satan" en az 5 satış ister.

**Güvenlik:**
- `pm_campaign`, `pm_popup` → yalnız `manage_woocommerce`; `pm_layout` → yalnız `edit_theme_options`
  (Yazar/Editör sepet indirimi kampanyası yayımlayabiliyordu).
- Bülten popup'ı: hoş geldin kodu **yalnız e-postayla** gider, REST yanıtında `coupon` alanı yok; yanıt her durumda
  aynı (kayıtlı/müşteri olup olmadığı anlaşılmaz). Aynı posta kutusuna (ad+1@, a.d@gmail) tek kod
  (`Newsletter::canonical`, `pm_nl_coupon_issued` seçeneği).
- Şifre korumalı ürün `quick-view` ve `products` REST uçlarında dönmez. Düzen kaydında bileşen alanları şemayla
  temizlenir. Google girişinde başka Google kimliğine bağlı hesap reddedilir. Gizli anahtarlar panele maskeli gelir.
  Herkese açık sayaçlar (popup görüntülenme/tıklama, bildirim tıklaması) IP başına sınırlı.

**Arşiv ve CSS:**
- Liste/mağaza sayfalarında (Yeni ürünler, Çok satanlar…) "Kategoriler" filtresi: `pm_cat` parametresi (virgüllü
  slug, alt kategoriler dahil), listede kalır. Aramada gösterilmez.
- "Marka/Markalar/Brand/Üretici" adlı öznitelikler marka filtresi varken ayrıca gösterilmez (faksfotokopi'de 3 marka
  kutusu vardı).
- Hızlı çipler (İndirimde, Yeni gelenler, Stokta, Kargo bedava) yalnız o sayfada en az bir ürünü varsa görünür.
- Mobil filtre çekmecesi uzun içerikte kayar (`min-height: 0`). Dokunmatikte küçük bağlantılara (sayfa yolu, alt bilgi,
  ürün kategorileri, kart markası) ≥ 24 px dokunma alanı; slider noktalarının dokunma alanı 24 px. Mobilde güven
  kutusu yazısı 12 px. Güven kutularına isteğe bağlı bağlantı.

### 0.2.16 (31.10.2026) — Yetkili Satıcı kartında belge gösterilmez

- Kart yalnız bilgi kartı: çıktıdan `<a class="vst-auth-doc">…</a>`, `<div class="vst-auth-modal">…</iframe></div></div></div>`
  ve " Yetki belgesini aşağıdan görüntüleyebilirsiniz." cümlesi çıkarılır (yedek: CSS `display:none`). 0.2.15'teki
  "kartın tamamı tıklanır" ve `pd_auth_hint` metni geri alındı. **PivoXML bu işaretlemeyi değiştirirse haber verin.**

### 0.2.15 (31.10.2026) — Yetkili Satıcı kartı

- **Yetkili Satıcı kartı** (`VST_Authorized_Seller::auto_render`) artık WhatsApp kartının (38) altında, öncelik **39**'da;
  WhatsApp kartı kalıbında pastel sarı. Kartın tamamı belgeyi açar (`.vst-auth-doc` bağlantısı kartı kaplar, düğme
  yazısı yalnız ekran okuyucuya kalır; `data-vst-auth-open` penceresi aynen çalışır). Çıktıdaki
  "Yetki belgesini aşağıdan görüntüleyebilirsiniz." cümlesi tema metni `pd_auth_hint` ile değiştirilir — **PivoXML bu
  cümleyi değiştirirse eşleşme düşer (zararsız, eski cümle görünür); haber verin.**
- Sepet çekmecesi ara toplamında "(KDV dahil)" eki yok (etiket zaten "Ara toplam (KDV dahil)").

### 0.2.14 (31.10.2026) — hız paketi

- En önemli görsel (LCP): `<head>`'de `rel=preload` (ana sayfa banner/ilk slayt, ürün ana görseli, arşivde ilk kart);
  `pm_img_priority()` ile hemen + `skip-lazy` + `data-no-lazy` (LiteSpeed/WP Rocket vb. tembel yükleme atlar);
  banner/slider görsellerinde kesin `aspect-ratio` (yer tutucu kayması yok). Arşivde ilk 4 kart hemen yüklenir.
  Header logosu normal öncelik, footer/menü logosu tembel.
- Sayfa geçişleri: WordPress speculation rules "moderate" (fareyle üzerine gelince) önceden indir / önceden çiz /
  kapalı (Pivomart → Hız); sepet, ödeme, hesap, favoriler, sepete ekle hariç.
- Google etiketleri (GA4/Ads): ilk etkileşimde ya da yüklemeden 5 sn sonra; sipariş tamamlandıda hemen (ayar).
- **PivoXML'e not:** canlı alışveriş/ziyaret sayaçları "önceden çiz" modunda `document.prerendering` iken saymamalı
  (`prerenderingchange` sonrası saymalı) — tema varsayılanı "önceden indir" olduğu için bugün etkilenmez.

### 0.2.13 (31.10.2026)

- Sayfa düzeni düzenleyicisi v2 (sayfa kurucu): bölüm kartları + 12 sütunda gerçek genişlikte bileşen döşemeleri,
  sağda yapışkan ayar paneli (İçerik / Görünüm sekmeleri, genişlik ve cihaz düğmeleri), simgeli aramalı bileşen
  galerisi, bölümler arası "+ Bölüm ekle", sürükle-bırak (bölüm ve bileşen, bölümler arası), kaydedilmemiş değişiklik
  uyarısı. Kayıt biçimi değişmedi. Tasarım: `docs/superpowers/specs/2026-10-31-duzen-duzenleyici-v2-design.md`.

### 0.2.12 (31.10.2026)

- Sayfa düzenleri: zengin metin alanları **WordPress editörüyle** (Görsel/Kod, H2–H4, liste, bağlantı, medya);
  tekrarlanan satırlarda tıklayınca hafif editör. Bölümler ve bileşenler **sürükle-bırak** ile sıralanır (bileşen
  başka bölüme de taşınır).
- SSS bileşeni: başlık (H2/H3), **schema.org FAQPage** JSON-LD (açılıp kapanır), "Sade akordeon" görünümü,
  yanıtlarda biçimlendirme.

### 0.2.11 (31.10.2026)

- Slider (`hero-slider`) büyük ana banner olarak kullanılabilir: "Oran: otomatik"te tüm slaytlar ilk görselin oranında
  (telefonda mobil görselin), fazladan boşluk yok. Sayfa başlık alanıyla sınıf çakışması giderildi (`header.pm-hero`).

### 0.2.10 (31.10.2026)

- **Sözleşme satıcı bilgileri (ters köprü):** `option_vst_settings` süzgeci — `vst_settings['seller']` içinde BOŞ olan
  `unvan, adres, telefon, eposta, mersis, vergi_dairesi, vergi_no, iade_kargo` alanları temanın Mağaza bilgilerinden
  doldurulur (PivoXML'de dolu alan önceliklidir). Vergi temada tek alan ("Şişli VD / 1234567890") → bölünür; yeni tema
  alanı `facts.iade_firmalari` → `iade_kargo`. Not: PivoXML `vst_settings`'i okuyup başka bir alanı kaydederse
  doldurulmuş satıcı değerleri de kayda geçer (aynı değerler; zararsız). **PivoXML'den beklenen:** satıcı bilgisi
  eksikse sözleşme motoru temanın `pm_facts` verisini de okuyabilir ya da kurulum sihirbazı tema bilgisini önerebilir.
- İletişim haritası ayarları (İletişim bileşeni): konum = mağaza adresi / özel arama metni / koordinat / Google
  Haritalar bağlantısı (embed `src`, `@lat,lng` ya da işletme kaydındaki `!3d…!4d…`), yakınlaştırma, yükseklik,
  tıklayınca/hemen yükle. Saf hesap `Pivomart\Maps` (testli).

### 0.2.9 (31.10.2026)

- Sepet çekmecesinden "Sepeti boşalt" ve "Kargo (KDV dahil): … üzeri bedava" satırı kaldırıldı (sepet sayfasındaki
  "Sepeti boşalt" düğmesi duruyor).

### 0.2.7 (31.10.2026)

- Sepet çekmecesi önerisi, en az adetli ürün: adın sonunda "12 Adet", fiyatın yanında "/ Birim Fiyat", altta
  altında "KDV Dahil" (0.2.8; tek adetli öneride fiyatın yanında); düğme yalnız "+" (adetle ekler). Metinler
  Pivomart → Metinler (`drawer_sug_pack`, `drawer_sug_unit`, `drawer_sug_vat`).

### 0.2.6 (31.10.2026)

- Header'da masaüstü **hesap açılır menüsü** (giriş yapmış müşteri): `wc_get_account_menu_items()` öğeleri (eklentilerin
  eklediği sekmeler dahil), tıklama/üzerine gelme, Esc/dışarı tıklama ile kapanır; dar ekranda bağlantı Hesabım'a gider.
- Google ile giriş/üyelik sonrası **ana sayfaya** yönlenir (giriş ödeme sayfasından başlatıldıysa ödemeye döner);
  ana sayfada toast: yeni üyeye "Üye olduğunuz için teşekkürler!", var olana "Hoş geldiniz…" (`pm_flash` çerezi, 2 dk,
  JS okuyup siler; metinler Pivomart → Metinler).

### 0.2.5 (31.10.2026)

- Fotoğrafı olmayan ürünler sona (Pivomart → Ürün kartı ve liste, varsayılan açık): kategori/arama/marka/liste
  sayfalarında SQL sıralaması (`_thumbnail_id` yok → sonda; stokta olmayanları sona atma ile birlikte), vitrinler,
  sepet önerileri, benzer ürünler ve alternatiflerde `pm_images_first()`. Elle seçilen ürünlerin sırası korunur.
- "Son fırsatlar (az stok)": yeni liste türü `lowstock` (Ürün listesi sayfaları) ve vitrin kaynağı `low_stock`;
  eşik `archive.lowstock_max` (varsayılan 10). Kaynak: `wc_product_meta_lookup.stock_quantity` (1…eşik-1, stokta),
  en az kalan önce. PivoXML stok güncellemesini Woo yöntemleriyle yaptığı sürece liste anında güncel (önbellek
  `products` sürümüne bağlı).
- Liste adresi eklendiğinde/değiştiğinde ilk ziyaret 404 vermez (kayıt isteğinde yeni kurallar da yazılır).

### 0.2.4 (31.10.2026)

- En az adet stoktan büyükse (kural 24, stok 12) mağazada **stok kadar** sayılır: tema `_vst_min_qty` okumasını
  (`get_post_metadata`) ön yüzde süzer → PivoXML'in adet kutusu, `min_qty_validate`, `min_qty_validate_update`,
  `snap_min_qty`, liste düğmesi hepsi aynı değeri görür; müşteri kalan stoğu hatasız ekler. Yönetimde ve PivoXML'in
  kendi REST uçlarında gerçek değer okunur. Saf kural: `Pivomart\Qty::cap_min()` (testli). Kalıcı çözüm §11 madde 4.

### 0.2.3 (31.10.2026)

- Sepet çekmecesi önerileri en az / paket adedini (PivoXML `_vst_min_qty`, `_vst_bundle` → `woocommerce_quantity_input_args`)
  kullanır: "+6" düğmesi, "6 adet eklenir · toplam" notu, sepete o adetle eklenir (eskiden 1 gönderilip reddediliyordu).
  Ortak yardımcı `pm_min_add_qty()` (`inc/woo/loop.php`).
- Çekmecede ürün adlarındaki `&amp;` vb. düzgün görünür.

### 0.2.2 (31.10.2026) — teslim öncesi düzeltmeler

- Mobil filtre çekmecesi ekran boyunda; uzun filtre listesi kesilmiyor, kendi içinde kayıyor.
- Sepet sayfası önerileri sepet bölümünün altında, tüm genişlikte; sütun = önerilen ürün sayısı (en çok 6).
- Tüm Kategoriler / mobil kategori menüsü: menü JSON adresi göreli (https sitede "karışık içerik" engeli → boş menü).
- Favoriler sayfası `wishlist`, `favoriler` ya da `favorilerim` adresinde olabilir (`pm_wishlist_page()`, filtre
  `pm_wishlist_slugs`); header/mobil favori ikonu buna göre.
- Banner: yalnız `instock` ürün görselleri (ön siparişe açık da hariç); kaynakta **elle ürün seçimi** (ad/SKU araması,
  WooCommerce Store API) ve kategori/marka listelerinde arama.
- KDV: sepet çekmecesi "Ara toplam (KDV dahil)" ve "Kargo (KDV dahil)"; sepet ve ödeme sayfasında ara toplamın
  yanında "(KDV dahil)". Kargo yöntemi "vergilendirilir" ise gösterilen kargo ücretine KDV eklenir (Facts
  `kargo_vergili`); Lider/faksfotokopi'de kargo "vergilendirilmez" → 115 ₺ ödenen tutarın kendisi. Ücretsiz kargo
  eşiği KDV dahil ara toplama göre (WooCommerce ile aynı).
- Sepeti boşalt: sepet sayfasında (Woo sepet nonce'u ile POST), onaylı. (Çekmecedeki düğme 0.2.9'da kaldırıldı.)
- Yeni kanca: `pm_after_wc_content` (sepet/ödeme/hesap sayfasında Woo bölümünün hemen altı).

### 0.2.1 (31.10.2026)

- Ürün galerisi: dikey/uzun görsel kare kutudan taşıp kesilmiyor (Lider'de canlı).
- Yedekle / taşı: dışa aktarılan dosyada `refs` (kimlik → kategori/marka slug'ı, sayfa yolu, ürün SKU'su). Başka
  siteden gelen dosya içe aktarılırken kimlikler bu eşlemeyle karşı sitenin kimliklerine çevrilir; görsel ve menü
  kimlikleri boşaltılır (siteye özgü); bulunamayanlar raporlanır. Kod: `pm_panel_refs()`, `pm_panel_localize()`
  (`inc/admin/panel.php`).

### 0.2.0 (31.10.2026) — 0.1.0'dan sonra gelenler (hepsi Lider'de canlı)

| Konu | PivoXML'i ilgilendiren |
|---|---|
| Woodmart tarzı **tema ayarları paneli** (yönetimde Pivomart menüsü; sekmeler, dışa/içe aktarma) | Ayarlar hâlâ `pm_settings` seçeneğinde; yalnız değişen anahtarı yazın (10. bölüm). Dışa aktarmada gizli alanlar (Google sırrı) çıkarılır. |
| Form tabanlı **Sayfa düzenleri** (ana sayfa, footer; banner/kategori/vitrin) | Vitrin kaynaklarına `most_viewed` eklendi (yukarıdaki tablo). |
| **Google ile giriş** (Pivomart → Giriş ve üyelik: Client ID + Secret, açık/kapalı) | Dönüş adresi Woodmart'la aynı: `{hesabim}/google/oauth2callback`. Woodmart'tan gelen sitede Google Console değişikliği gerekmez. Yönetici/editör (`edit_posts`) hesapları Google ile giremez. Kullanıcı eşleşmesi `pm_google_sub` user metası. |
| Üyelikte şifre kuralı: en az 6 karakter, güç ölçer kaldırıldı | Eklenti `wc-password-strength-meter` betiğini geri eklemesin. |
| Hesabım → **Gizlilik ve izinler** (bülten, stok bildirimleri, cihaz izinleri) | Canlı alışveriş izni anahtarları (yukarıdaki tablo). |
| Marka sayfasında kategori listesi; filtre sayıları stok dışı gizliyse onları saymaz; aynı adresli kopya kategoriler birleşir | — |
| Ürünsüz kategori: "bulunamadı" yerine benzer kategoriler + son bakılanlar + sekmeli vitrin (çok satanlar / çok ziyaret edilenler / fırsat) | `vst_performance_daily` okunur. "Fırsat" sekmesi Woo indirimli fiyatından (`wc_get_product_ids_on_sale`) beslenir; PivoXML indirimleri Woo'nun `sale_price` alanına yazmıyorsa bu sekme ve `/firsat-urunleri/` boş kalır. |
| Woo fiyat son eki ("KDV dahil") varsa tema ikinci not eklemez | — |
| Sayfa içi bağlantılar (`#…`) yapışkan header'ın altında kalmaz | — |

### Canlı durum (01.11.2026)

liderkirtasiye.com.tr: Pivomart **0.2.23** + **Pivomart Child 1.0.0 (etkin)**. faksfotokopi.com: mağaza sahibi zip ile
kurdu/günceller (sunucu erişimimiz yok). PivoXML yükseltmesi (aşağıdaki not) hâlâ PivoXML tarafında.

### Canlı durum (31.10.2026)

liderkirtasiye.com.tr: Pivomart **etkin**; Woodmart, WoodMart Core, Elementor pasif. PivoXML (velocity-storefront)
canlıda **0.64.0**, yerelde **0.68.0** — tema 0.68.0 ile doğrulandı. **Canlıdaki eklenti 0.68.0'a yükseltilmeli**
(Query Monitor'deki `_global_unique_id` uyarısı 0.64'ten geliyor).

### Önceki kayıt (30.10.2026)

**30.10.2026 itibarıyla:** Pivomart 0.1.0 liderkirtasiye.com.tr'de **ETKİN** (Woodmart Child yerine). Elementor ve
Pro Elements pasif (WoodMart Core zaten pasifti). Elementor'la yapılmış bilgi sayfaları (İade, Teslimat, Kullanım
Koşulları, KVKK, Gizlilik) tema içeriğine taşındı; Mesafeli Satış ve Ön Bilgilendirme sayfaları **PivoXML'in sözleşme
şablonunu** gösteriyor (tek kaynak: Velocity → Sözleşmeler). Geçiş öncesi tam yedek sunucuda:
`/root/backup-pivomart-oncesi-20261030-1347`.

PivoXML tarafında şimdi yapılacaklar: canlıdaki eklentinin **0.64.0 → 0.68.0** yükseltmesi, satıcı bilgilerinin
(`vst_settings['seller']`) dolu olduğunun kontrolü ve aşağıdaki 11. bölümdeki düzeltmeler.


Canlı sitede **0.64.0**, yerel geliştirmede **0.68.0** var. Tema 0.68.0 ile doğrulandı; canlıda 0.68.0'a
yükseltilecek. Kanca adı/öncelik, meta anahtarı veya CSS sınıfı (`vst-auth*`, `vst-hidden-field`,
`vst-cf`, `wc-vst-shipped`, `wc-vst-production`) değişikliklerini sürüm notunda belirtin.

## 10. Siteyi Pivomart'a geçirirken iç sayfaların taşınması (sözleşmeler, bilgi sayfaları)

Woodmart/Elementor ile kurulmuş bir siteyi Pivomart'a geçirirken Mesafeli Satış Sözleşmesi, Ön Bilgilendirme Formu,
KVKK, Gizlilik, İade, Teslimat, Hakkımızda gibi sayfaların içeriği **her sitede farklı kalıpta** (farklı parçacıklar,
akordeonlar, sekmeler, Woodmart metin blokları) yapılmıştır. Tema bunu kalıbı bilmeden taşıyacak aracı içerir.
PivoXML geçiş akışında bu aracı aşağıdaki sırayla kullanmalıdır.

### İş bölümü: sözleşmeler PivoXML'de, bilgi sayfaları temada

Her sitenin sözleşmesi farklı olabileceği için **yasal sözleşmelerin tek sahibi PivoXML'dir**:

| Sayfa | Sahibi | Nasıl |
|---|---|---|
| Mesafeli Satış Sözleşmesi, Ön Bilgilendirme Formu | **PivoXML** (sözleşme motoru) | Şablon `vst_contract_templates`; `{{satici_*}}`, `{{siparis_*}}` değişkenleri; ödeme sayfasında açılır pencere + onay kutusu; siparişte doldurulup e-postaya ek. Tema yalnız sayfayı gösterir (`the_content`), PivoXML'in `public_view` filtresi değişkenleri doldurur. |
| `{{değişken}}` içeren her sayfa (ileride KVKK, İade vb. PivoXML'e alınırsa) | **PivoXML** | Tema taşıma aracı bu sayfaları **atlar** (`pm_migrate_pivoxml_owned()`: `{{…}}` içeren ya da `VST_Contracts::docs()` slug'ındaki sayfa). |
| Diğer bilgi sayfaları (Hakkımızda, Teslimat, Yardım…) | Tema | Taşıma aracı + `[pm_bilgi]` kısa kodları. |

**Satıcı kimliği tek kaynak:** ünvan, adres, telefon, e-posta, MERSİS, vergi dairesi/no PivoXML'de
`vst_settings['seller']` içinde tutulur. Tema, kendi "Mağaza bilgileri" alanı **boşsa** bu değerleri oradan okur
(`pm_facts` filtresi, `inc/compat/pivoxml.php`). Öneri: PivoXML kurulum sihirbazı satıcı bilgisini yalnız kendi
ayarına yazsın, temada bu alanlar boş kalsın → site, sözleşme ve footer her zaman aynı bilgiyi gösterir.
Not: "iade kargo" eşlenmez (temada *kim öder*, PivoXML'de *kargo firmaları*).

PivoXML'den beklenen: sözleşme sayfa slug'ları (`mesafeli-satis-sozlesmesi`, `on-bilgilendirme`) değişirse
`VST_Contracts::docs()` güncel kalsın (tema oradan okur); yeni sözleşme türleri eklenirse aynı listeye eklensin.

### Ön koşullar (sıra önemli)

1. **Mağaza bilgileri dolu olmalı** (Pivomart → Mağaza bilgileri): ticari ünvan, açık adres, telefon, e-posta,
   WhatsApp, MERSİS no, vergi no, iade süresi, hazırlık günü; WooCommerce kargo bölgesi ve banka hesapları.
   Taşıma sırasında metindeki bu değerler `[pm_bilgi anahtar="…"]` kısa koduna çevrilir; bilgi boşsa çevrilmez.
   PivoXML bu bilgileri kendi mağaza kaydından doldurabiliyorsa taşımadan **önce** doldurmalıdır. Ayarlar
   `pm_settings` seçeneğinde durur; **yalnız değişen anahtarı** yazın, diğer ayarları silmeyin
   (`save()` tüm diziyi yazar):


```php
$v = (array) get_option( 'pm_settings', array() );
$v['facts']['unvan']  = sanitize_text_field( $unvan );   // anahtarlar: unvan, adres, telefon, eposta, whatsapp,
$v['facts']['mersis'] = sanitize_text_field( $mersis );  // mersis, vergi, iade_suresi, hazirlik_gunu, kesim_saati
\Pivomart\Settings::save( $v );                         // önbellek temizlenir, sayfalar güncellenir
```

2. **Elementor ve (Woodmart parçacıkları varsa) WoodMart Core etkin kalmalı.** Araç sayfayı Elementor'a çizdirip
   ziyaretçinin gördüğü metni alır. Eklentiler kapalıysa `_elementor_data` içindeki tüm metin alanlarını toplar
   (daha az düzgün ama çalışır).
3. Önce **deneme** (değişiklik yapmaz), rapor gözden geçirilir, sonra gerçek taşıma.

### Çalıştırma

WP-CLI varsa:

```bash
wp pivomart migrate_pages --dry-run            # rapor: hangi sayfa taşınacak/atlanacak, kontrol listesi
wp pivomart migrate_pages --dry-run --page=123 --show   # tek sayfanın dönüşmüş HTML'i
wp pivomart migrate_pages                      # taşı
```

WP-CLI yoksa (paylaşımlı sunucu) PivoXML eklentisi PHP'den çağırır:

```php
if ( function_exists( 'pm_migrate_pages' ) ) {
	$report = pm_migrate_pages( array( 'dry' => true ) );      // ids => [..], force => true seçenekleri de var
	// her satır: id, title, status (would|migrated|skipped), reason, via (render|data), chars, facts, check[], html
}
```

### Araç ne yapar

- Ana sayfa, mağaza/sepet/ödeme/hesap sayfaları ve **ürün/vitrin parçacığı içeren sayfalar** (ürün listesi, slider,
  banner, marka, kategori…) atlanır: bunlar metin sayfası değildir, tema düzeniyle (Sayfa düzenleri) kurulur.
- Kalan sayfaların çıktısı sade HTML'e indirilir: paragraf, h2–h4, liste, tablo, kalın/italik, http(s)/mailto/tel
  bağlantıları. Stil, betik, form, görsel, gizli mobil kopyalar ve sarmalayıcılar silinir. Akordeon/sekme başlıkları
  h3 olur; içerikteki h1 h2'ye iner (sayfada tek h1 sayfa başlığıdır).
- Ünvan, adres, telefon, e-posta, MERSİS, vergi no, kargo eşiği/ücreti, hazırlık günü **bugünkü değerle birebir**
  eşleşiyorsa kısa koda çevrilir. Mağazanın kendi `tel:`/`mailto:` bağlantıları düz metne iner.
- **Kontrol listesi:** mağaza bilgileriyle eşleşmeyen telefon, e-posta, WooCommerce'te olmayan IBAN ve
  "Adres:" satırı olup mağaza adresiyle eşleşmeyen sayfalar raporlanır. Bunlar çoğunlukla eski/yanlış bilgidir;
  **sözleşmelerde mutlaka bir insan tarafından düzeltilmelidir** (araç yasal metni kendisi değiştirmez).
- Eski içerik `_pm_pre_migration_content` metasına yazılır, Elementor verisi silinmez; sayfaya
  `_pm_from_elementor` tarihi eklenir. Geri dönüş: `_elementor_edit_mode` = `builder`.

### PivoXML'den beklenen

- Geçiş sihirbazında: (1) mağaza bilgilerini doldur → (2) `pm_migrate_pages( dry )` raporunu yöneticiye göster
  (sayfa sayısı, atlananlar ve nedeni, kontrol listesi) → (3) onayla → taşı → (4) kontrol listesi boşalana kadar
  yöneticiyi ilgili sayfaya yönlendir → (5) ancak bundan sonra Elementor / WoodMart Core'u pasifle.
- Yasal sayfalar boşsa ya da hiç yoksa PivoXML kendi şablonlarını `[pm_bilgi]` kısa kodlarıyla yazabilir
  (ör. "Satıcı: [pm_bilgi anahtar=\"unvan\"]"); tema bu kısa kodları her sayfada doldurur.
- Woodmart çocuk temasının kısa kodları (`[magaza_detay]`, `[magaza_banka_hesaplari]`, `[site_url]`, `[site_adi]`,
  `[tarih]`) tema tarafından desteklenir; içerikte kalmaları sorun değildir.

## 11. PivoXML'den beklenen düzeltmeler (tema tarafında görüldü)

1. ~~`VST_Merchant::gtin` içinde `is_internal_meta_key( '_global_unique_id' )` uyarısı~~ — 0.68.0'da düzeldi; canlı
   hâlâ 0.64.0 olduğu için uyarı sürüyor → **canlıyı 0.68.0'a yükseltin.**
2. Ön yüz varlıkları her sayfada yükleniyor (`live-shopping*.css/js`, `growth.css/js`, `ask-price.js`,
   `add-to-cart-variation` bağımlılığı). Yalnız gereken sayfada (ör. canlı alışveriş açıkken, ürün sayfasında)
   kuyruklanmalı — PageSpeed puanını doğrudan etkiliyor.
3. İl/ilçe seçimi ve ülke gizleme (`VST_Checkout`) yalnız ödeme sayfasında çalışıyor. **Hesabım → Adresler**
   (`woocommerce_billing_fields` / `woocommerce_shipping_fields`, uç nokta `edit-address`) formunda da ilçe, ile
   bağlı açılır liste olmalı ve `checkout.js` orada da yüklenmeli. (Tema, tek ülkeye satışta ülke alanını her
   formda zaten gizler.)
4. **En az adet > stok** (`VST_Bundle::get_min_qty`): stok takipli, ön siparişe kapalı üründe stok en az adetten azsa
   en az adet = stok olmalı (ör. kural 24, stok 12 → 12 satılabilsin). Bugün `min_qty_validate` "en az 24" diye
   reddediyor, `snap_min_qty` sepeti 24'e yuvarlayıp stok hatasına düşürüyor. Tema bunu geçici olarak meta okumasını
   süzerek çözüyor (0.2.4); eklentide `get_min_qty()` içinde `min( $min, $stock )` yapılınca tema süzgeci etkisiz
   kalır (aynı sonucu verir). Mağaza geneli `global_min_qty()` ayarı da aynı kurala uymalı (tema onu süzemiyor).

5. **Google Merchant — paket / en az adet (YÜKSEK).** ~6.500 üründe `_vst_min_qty` > 1. **Karar (31.10.2026):**
   mağaza sahibi beslemede ve sayfada **adet fiyatını** istiyor (satış kaygısı); tema 0.2.19 `shop.pack = unit` ile
   sayfada ve kartta "En az N adet · Sepete X eklenir" notu gösteriyor. Google kuralı (alınabilecek en az miktarın
   toplam fiyatı — https://support.google.com/merchants/answer/6324371) bu haliyle hâlâ karşılanmıyor; mağaza sahibi
   bunu biliyor. Tam uyum gerekirse iki yol: (a) `shop.pack = total` (tema beslemeyi de çarpar), (b) en az adet
   kuralını kaldırıp "Çok Al Az Öde" kademesine çevirmek. Merchant yeniden incelemesini mağaza sahibi isteyecek.
6. **"Fiyat Sorunuz" (`VST_Ask_Price`)**: fiyat sayfada gizlenirken JSON-LD/besleme fiyat göndermeye devam ediyor →
   sayfada doğrulanamayan fiyat. Ya tükenmiş üründe fiyat görünür kalsın ya da bu ürünler beslemeden çıkarılsın.
7. **Yerel envanter**: Merchant'ta "ücretsiz yerel listelemeler / yerel envanter reklamları" eklentisi açıkken beslemede
   mağaza stoğu yok → binlerce üründe uyarı. Kullanıcı eklentileri kaldırdı. İleride istenirse beslemeye
   `excluded_destination` (free_local_listings, local_inventory_ads) ya da `store_code` + yerel envanter beslemesi.
8. **Marka verisi**: JSON-LD markayı ürün verisinden alıyor (doğru). Lider'de 23.147 üründen 11'i markasız;
   faksfotokopi'de örnekte markasız ürün var (ör. HP 151A orijinal toner). Markasız ürünlere marka atanmalı (tahminle
   değil).
9. **Kimlik**: faksfotokopi.com'un WordPress site adı "Lider Kırtasiye" (başlıklar, og:site_name, Yetkili Satıcı
   cümlesi). Merchant'taki mağaza adıyla aynı olmalı.

## 12. Yeni site geçişi: faksfotokopi.com (Woodmart → Pivomart)

31.10.2026 tarihinde sitenin herkese açık sayfalarına dışarıdan bakıldı (salt okuma). Bulgular ve geçiş sırası:

### Bulgular

- Etkin eklentiler (sayfa kaynağından): **elementor, pro-elements, velocity-storefront (PivoXML), woocommerce,
  woo-custom-product-addons, google-site-kit, wp-consent-api**. Tema: Woodmart (header/menü Woodmart).
- 20 sayfa. **Elementor ile işaretli:** Ödeme ve Teslimat Politikası, İptal ve İade Koşulları, Yeni Ürünler,
  Çok Satanlar, KVKK, Çerez Politikası, Üyelik Sözleşmesi, Mesafeli Satış Sözleşmesi, Gizlilik Politikası, Sipariş
  Takip, Banka Hesap Bilgileri, Favoriler, Karşılaştır. **Elementor'suz:** Ana sayfa, Hakkımızda, İletişim, Mağaza.
  WPBakery izi yok.
- Ürün site haritası 59+ dosya (binlerce ürün) → geçişten sonra performans gerçek veriyle ölçülmeli.

### Sayfa sayfa ne olacak

| Sayfa | Geçişte |
|---|---|
| Mesafeli Satış Sözleşmesi (+ Ön Bilgilendirme varsa) | **PivoXML sözleşme motoru** (10. bölüm); taşıma aracı atlar |
| Ödeme ve Teslimat, İptal ve İade, KVKK, Çerez, Gizlilik, Üyelik Sözleşmesi, Hakkımızda | `wp pivomart migrate_pages` ile tema içeriğine taşınır (**Elementor etkinken**) |
| Ana sayfa | Pivomart → Anasayfa düzeni (bannerlar, kategoriler, vitrinler) |
| Mağaza, Sepet, Ödeme, Hesabım | WooCommerce + tema (değişiklik gerekmez) |
| Çok Satanlar, Yeni Ürünler | Temanın liste adresleri (`/cok-satanlar/`, `/yeni-urunler/`; Pivomart → Ürün kartı ve liste). Aynı adresli eski Elementor sayfaları **taslağa alınmalı** (tema kuralı önce gelir ama yönetimde karışıklık olmasın). |
| Banka Hesap Bilgileri | Tema bileşeni (`bank-accounts`; WooCommerce BACS hesaplarından). Sayfa içeriği taşınır ya da bileşenle değiştirilir. |
| Sipariş Takip | Tema bileşeni (`order-tracking`) |
| Favoriler | Tema favori çekmecesi. **Woodmart'ta kayıtlı müşteri favorileri ayrıca taşınmalı** (Woodmart wishlist tablosu → tema; araç henüz yok, Lider'de de bekliyor). |
| **Karşılaştır** | Pivomart'ta karşılaştırma yok → sayfa taslağa alınıp `/` ya da `/magaza/`'ya 301. |
| İletişim | Sayfa içeriği kalır; PivoXML iletişim formu (`.vst-cf`) varsa tema biçimlendirir. |

### Sıra (öneri: önce sitenin kopyasında/staging'de)

1. Yedek (veritabanı + `wp-content`).
2. PivoXML'i **0.68.0**'a yükselt; satıcı bilgileri (`vst_settings['seller']`) dolu olsun.
3. `pivomart-0.2.23.zip`'i yükle, **etkinleştirmeden** Elementor açıkken: `wp pivomart migrate_pages --dry-run` →
   raporu gözden geçir (kontrol listesi: eski telefon/e-posta/IBAN) → `wp pivomart migrate_pages`.
4. Pivomart'ı etkinleştir → **13. bölümdeki ayar dosyasını içe aktar** (Lider yapısı birebir). Sonra yalnız logo,
   banner görselleri ve istenirse renkler; menü konumları (WordPress menüleri kalır, yalnız yerlerine atanır),
   banka hesapları (WooCommerce → BACS).
5. Google ile giriş Woodmart'ta açıksa: Pivomart → Giriş ve üyelik → aynı Client ID/Secret (dönüş adresi aynı).
6. **woo-custom-product-addons** ile ürün sayfasını dene (ek alanlar, fiyat değişimi, sepete eklenen veri). Lider'de
   bu eklenti yoktu; tema ile birlikte doğrulanmadı. Sorun olursa bize örnek ürün adresiyle bildirin.
7. Karşılaştır / eski liste sayfalarını taslağa al, 301'leri ekle.
8. Woodmart, WoodMart Core, Elementor, Pro Elements'i pasifle. Önbelleği temizle (LiteSpeed varsa `purge all`).
9. Kontrol: ana sayfa, bir kategori, bir ürün (ek alanlı dahil), sepet, ödeme (sözleşme penceresi), Hesabım,
   tüm taşınan sayfalar, mobil görünüm, PageSpeed.

Geri dönüş: Woodmart'ı yeniden etkinleştirmek yeterli; taşınan sayfalarda `_elementor_edit_mode` = `builder`
yapılınca Elementor içeriği geri gelir (veri silinmedi).

## 13. Lider yapısını faksfotokopi.com'a birebir aktarma (ayar dosyası)

İki site aynı şirketin (Lider Kırtasiye); yapı **birebir aynı** olacak, yalnız renkler ve banner görselleri
değişebilir. Bunun için Lider'in canlı ayarlarından hazırlanmış dosya:
**`pivomart-ayarlar-lider-yapisi-faksfotokopi.json`** (tema 0.2.1 ile birlikte verilir).

### İçinde ne var

- Tüm tema ayarları: renkler, yazı tipi, header (arama ortada, neon "Kampanyalar" düğmesi), ürün kartı, kategori/liste
  ayarları (sol filtre, 24 ürün, 4 sütun), ürün sayfası, sepet/ödeme, giriş-üyelik, footer, mobil, bildirimler,
  ölçüm (kimlikler boş), **firma bilgileri** (aynı şirket: ünvan, adres, telefon, e-posta, MERSİS, WhatsApp,
  çalışma saatleri, iade süresi, hazırlık günü).
- Sayfa düzenleri: **Anasayfa** (hero + 2 banner, kayan şerit, kategori daireleri, çok satanlar, yeni ürünler,
  güven kutuları, kategori vitrinleri, markalar), **Footer**, Hakkımızda, İletişim, Banka Hesap Bilgileri, Sipariş
  Takip, Yardım (SSS), Çok Satanlar, Yeni Ürünler, Fırsat Ürünleri.
- `refs`: Lider kimliklerinin faksfotokopi karşılıkları (önceden eşlendi):

| Lider kategorisi | faksfotokopi kategorisi |
|---|---|
| kartus-ve-toner (hero) | `yazici-sarf-malzemeleri` |
| hp-kartus | `hp-orijinal-kartuslar` |
| canon-kartuslar | `canon` |
| muadil-toner-ve-kartuslar | `muadil-sarf-malzemeler` |
| usb-flash | `bellek` |
| masaustu-gerecleri | `masaustu-gerecleri` |
| hesap-makineleri | `hesap-makineleri` |
| yazici-tarayici | `baski-cozumleri` |

  Sayfalar aynı adreslerle eşlenir; Lider'in `kvkk-aydinlatma-metni` → `kisisel-verilerin-korunmasi`,
  `kullanim-kosullari-ve-uyelik-sozlesmesi` → `uyelik-sozlesmesi`. Bağlantılar da faksfotokopi adreslerine çevrildi
  (banner bağlantıları, footer'da Teslimat → `/odeme-ve-teslimat-politikasi/`, KVKK → `/kisisel-verilerin-korunmasi/`,
  Gizlilik → `/gizlilik-politikasi/`).

### İçinde ne yok (sitede seçilir)

- **Logo ve banner görselleri** (görsel kimlikleri her sitede farklı; içe aktarmada boşaltılır). Hero banner'da
  görsel seçilmezse kategorideki ürün fotoğrafları gösterilir — sayfa boş kalmaz.
- Google ile giriş gizli anahtarı (dosyalara hiç yazılmaz), GA4/Ads kimlikleri (Lider'de de boş).
- Menüler (WordPress menüleri sitede zaten var; Görünüm → Menüler'de konumlarına atanır).

### Adımlar

1. Temayı etkinleştirmeden önce faksfotokopi'de **"Yardım" sayfası oluştur** (adres `yardim`, içerik boş olabilir)
   — Lider'in SSS düzeni bu sayfaya gelir ve footer'daki Yardım bağlantısı 404 vermez. (İstenmezse atlanır: rapor
   "bu sitede olmayan sayfa" der, footer'dan bağlantı kaldırılır.)
2. Pivomart'ın en güncel sürümünü (0.2.23) etkinleştir.
3. **Pivomart → Yedekle / taşı → Yedekten geri yükle**: dosyayı seç, "sayfa düzenlerini de al" işaretli → İçe aktar.
4. Rapor şunu göstermeli: "Başka siteden alındı", 10 sayfa düzeni, ~1 görsel boş bırakıldı. "Bu sitede bulunamayanlar"
   listesinde yalnız **`#1600`** olabilir (Lider'de de silinmiş bir kategori; o vitrin gizli kalır — Anasayfa
   düzeninden kaldırılabilir ya da yeni kategori seçilebilir). Başka satır çıkarsa ilgili kategori adı değişmiştir:
   Anasayfa/Footer düzeninde yeniden seçilir.
5. Pivomart → Marka ve renkler: **logo** + istenirse renkler. Pivomart → Anasayfa düzeni: banner görselleri.
6. E-posta farklı olacaksa (ör. `info@faksfotokopi.com`) Pivomart → Mağaza bilgileri'nden değiştir.
7. Önbelleği temizle, ana sayfa / kategori / ürün / sepet / ödeme / footer bağlantılarını kontrol et.

Not: Dosya bir kez uygulanır; sonra iki sitenin ayarları bağımsızdır. Lider'de yapılan yeni bir düzen değişikliği
faksfotokopi'ye taşınmak istenirse Lider'de **Yedeği indir** → faksfotokopi'de **Yedekten geri yükle** yeterli
(0.2.1 ile kategori/sayfa eşlemesi otomatik; yalnız adı farklı kategoriler raporda çıkar).
