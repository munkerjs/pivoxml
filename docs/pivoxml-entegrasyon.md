# Pivomart ↔ PivoXML (velocity-storefront) entegrasyon sözleşmesi

Bu belge, PivoXML'i geliştiren ekip/ajan içindir: Pivomart temasının ürün sayfasında gösterdiği verileri PivoXML'in
**nereye, hangi biçimde** yazması gerektiğini anlatır. Tema veriyi yalnız okur; eklentiye dokunmaz.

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
| `_pm_compat_models` (meta, metin, her satır bir model) | Ürün | "Uyumlu modeller" çipleri (ör. yazıcı model adları); aramaya bağlanır. PivoXML doldurabilir. |
| `_vst_free_shipping` = `yes` | Ürün | "Bu ürün kargo bedava" bilgisi; ücretsiz kargo çubuğu hesabı. |
| En az adet / artış (`woocommerce_quantity_input_args` filtresi, `VST_Bundle`) | Eklenti | Kart, sepet, çekmece ve "uyumlu ürünler" düğmeleri bu adımla artar; Store API aynı kuralla doğrular. |
| Yetkili satıcı (`vst_settings.authorized_sellers`, `VST_Authorized_Seller::auto_render`) | Eklenti ayarı | Kart fiyatın altına (öncelik 15) taşınır; belge yoksa/muadilse gösterilmez. |
| Teslimat tahmini (`VST_Plugin::instance()->delivery`, öncelik 25) | Eklenti | Tükenmiş üründe tema bu satırı gizler (Merchant). |
| Kargo takip (`_vst_tracking_number`, `_vst_tracking_carrier`, `_vst_tracking_url`) + `wc-vst-shipped`, `wc-vst-production` durumları | Sipariş | Hesabım → Sipariş ayrıntısında takip kutusu ve renkli durum etiketleri. |

## 3. PivoXML'den beklenen düzeltmeler (tema tarafında görüldü)

1. `VST_Merchant::gtin` içinde `is_internal_meta_key( '_global_unique_id' )` uyarısı (WP_DEBUG açıkken) — Woo'nun
   `get_global_unique_id()` işlevi kullanılmalı.
2. Ön yüz varlıkları her sayfada yükleniyor (`live-shopping*.css/js`, `growth.css/js`, `ask-price.js`,
   `add-to-cart-variation` bağımlılığı). Yalnız gereken sayfada (ör. canlı alışveriş açıkken, ürün sayfasında)
   kuyruklanmalı — PageSpeed puanını doğrudan etkiliyor.
3. İl/ilçe seçimi ve ülke gizleme (`VST_Checkout`) yalnız ödeme sayfasında çalışıyor. **Hesabım → Adresler**
   (`woocommerce_billing_fields` / `woocommerce_shipping_fields`, uç nokta `edit-address`) formunda da ilçe, ile
   bağlı açılır liste olmalı ve `checkout.js` orada da yüklenmeli. (Tema, tek ülkeye satışta ülke alanını her
   formda zaten gizler.)
