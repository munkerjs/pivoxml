# Plan B — Pivomart: Ürün detay sayfası, sepet çekmecesi, sepet/ödeme, pazarlama kancaları

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Spec 5A/5B/5C/5D/7A'yı uygulamak: satış odaklı ürün sayfası (teknik kanca haritasına birebir uyumlu), sağdan açılan sepet, sepet ve ödeme görünümü, gerçek veriye dayalı pazarlama kancaları.

**Architecture:**
- Ürün sayfası WooCommerce `content-single-product.php` kanca sırasını korur. Tema parçaları spec 5A.4'teki önceliklerle kancalara eklenir; her parça `pm_product_part_<ad>_enabled` filtresiyle kapatılabilir.
- Ağır veriler `Cache::remember` ile ürün başına önbelleklenir: 30 günlük satış, 30 gün en düşük fiyat, alternatifler, çok satanlar.
- Saf mantık (`Pricing`, `Alternatives`, `Cutoff`) test edilir.

**Lider verisi (2026-10-30):**
- değişken ürün yok, indirimli ürün yok, yorum yok
- birçok üründe açıklama boş
- yukarı satış ve çapraz satış alanları boş

Tasarım bu durumda boş bölümleri gizler ve otomatik alternatiflerle dolar.

---

### Task 1: Saf mantık (TDD)

`inc/core/Pricing.php`:
- `lowest_30d(array $history, float $current, int $now): ?float` → son 30 günde geçerli olmuş en düşük fiyat (geçmiş: `[{price, ts}]`, artan sırada)
- `dropped(array $history, float $current, int $now): bool` → 30 gün içinde daha yüksek bir fiyattan şimdikine düştüyse

`inc/core/Alternatives.php`:
- `merge(array $manual, array $sameBrandCat, array $sameCat, int $exclude, int $limit = 6): int[]` → sıra korunur, tekrar ve hariç tutulanlar atılır

`inc/core/Cutoff.php`:
- `remaining(string $hhmm, int $now_ts, string $tz = 'Europe/Istanbul'): ?int` → bugün iş günüyse ve saat geçmemişse kalan saniye, yoksa null (Cumartesi/Pazar null)

- [ ] Her biri için test dosyası, kırmızı → yeşil, commit.

### Task 2: Fiyat geçmişi + çok satanlar + 30 günlük satış (WP)

`inc/woo/insights.php`:
- **Tablo `{prefix}pm_price_history`:** `id`, `product_id`, `price`, `regular`, `ts`; indeks `(product_id, ts)`. `dbDelta` ile `after_switch_theme` ve sürüm kontrolüyle kurulur.
- **Kayıt:** `woocommerce_product_object_updated_props` ya da `woocommerce_update_product` sonrası. Görüntülenen fiyat (`wc_get_price_to_display`) son kayıttan farklıysa satır eklenir. İlk görülen üründe tohum kaydı yazılır. 120 günden eski satırlar haftalık temizlenir (WP-Cron).
- **Okuma:** `pm_price_lowest_30d( $product )` ve `pm_price_dropped( $product )`; ürün başına 6 saat önbellek, `products` sürümüne bağlı.
- **30 günlük satış:** `pm_sales_30d( $product_id )` → `wc_order_product_lookup`'tan `SUM(product_qty)`; yalnız tamamlanmış/işleniyor siparişler, 6 saat önbellek.
- **Çok satanlar:** `pm_is_best_seller( $product )` → ürünün birincil kategorisinde `total_sales` ile ilk 10 (kategori başına 12 saat önbellek).
- **Kart rozetleri:** `pm_card_price_dropped` ve `pm_card_best_seller` filtreleri bağlanır.

### Task 3: Stok gelince haber ver

`inc/woo/stock-alerts.php`:
- **Tablo `{prefix}pm_stock_alerts`:** `id`, `product_id`, `email`, `consent_text`, `consent_at`, `token`, `created`.
- **Form gönderimi:** REST `POST pivomart/v1/stock-alert` (nonce + bal küpü + IP başına 10/saat transient sınırı + `is_email` + ürün tükenmiş olmalı + açık rıza işaretli).
- **Bildirim:** `woocommerce_product_set_stock_status` → instock olunca `wp_schedule_single_event`. Olay ürünün bekleyen kayıtlarına `wp_mail` gönderir (konu "{ürün} tekrar stokta"; içinde ürün ve iptal bağlantısı). Gönderilen kayıtlar silinir.
- **İptal:** `?pm_unsub=<token>` → kayıt silinir, düz metin onay gösterilir.
- **Temizlik:** günlük cron, 180 günden eski kayıtlar.

### Task 4: Ürün sayfası şablonu + galeri

- `woocommerce/content-single-product.php` (Woo'nunkiyle aynı kanca sırası, düzen sınıflarımızla)
- `components/product-body` (yapısal; varyant: `thumbs-bottom` | `thumbs-left` | `grid`)
- **Galeri:**
  - ana görsel `fetchpriority=high`
  - küçük resimler; CSS scroll-snap ile kaydırma
  - mobilde nokta + sayaç; masaüstünde üzerine gelince yakınlaştırma (`background-position`)
  - tıklayınca tam ekran (`dialog` öğesi)
  - rozetler galeri üstünde
  - `woocommerce_before_single_product_summary` 20'ye bağlanır; Woo'nun galerisi aynı öncelikten kaldırılır

### Task 5: Özet parçaları (spec 5A.3, 5A.4 öncelikleri)

`inc/woo/single.php`:

| Öncelik | Parça |
| --- | --- |
| 7 | marka satırı (`pm_display_brand` + SKU) |
| 10 | puan (yorum yoksa gizli; Woo kendisi gizler) |
| 12 | fiyat ekleri (kazanç, son 30 gün en düşük, KDV dahil, indirim bitiş sayacı) |
| 14 | ödeme bilgisi (yalnız ayarlardan gerçek veriyle) + kampanya kutusu |
| 16 | sosyal kanıt (≥ eşik) |
| 22 | uyumlu modeller (ürün meta `_pm_compat_models` — ürün düzenleme kutusu) |
| 26 | kesim saati sayacı (ayar varsa) |
| 28 | stok durumu ve çubuğu |
| `after_add_to_cart_button` 5 | Hemen Al (stokta ve satın alınabilirse) |
| 31 | tükendi kurtarma (haber ver formu + "benzerlerine göz at" bağlantısı) |
| 32 | eylemler (favori, paylaş) |
| 34 | toplu alım / teklif (ayar linki ya da WhatsApp) |
| 45 | güven kutuları + ödeme yöntemleri (Facts'tan) |

Ayrıca ücretsiz kargo durumu ("bu ürünle kargo bedava" / "sepetinizle X kaldı") 12'deki parçaya eklenir.

### Task 6: Alt bölümler

`woocommerce_after_single_product_summary`:

| Öncelik | Bölüm |
| --- | --- |
| 6 | Sıkça birlikte alınanlar (çapraz satışlar, onay kutuları, toplam, tek istekle ekleme) |
| 8 | Bu ürünün alternatifleri (satır görünümü, tek tıkla "Ekle") |
| 10 | Bilgi bölümü: sekmeler masaüstünde, akordeon mobilde; `woocommerce_product_tabs` filtresi korunur. Ek sekmeler: "Ürün özellikleri" (açıklama boşsa ilk sekme), "Teslimat ve iade" (Facts metni) |
| 20 | Benzer ürünler (kaydırmalı kart) |
| 25 | Son gezilenler (localStorage + REST `pivomart/v1/products?ids=`) |

- Woo'nun `upsell_display` (15) ve `output_related_products` (20) kaldırılır; eşdeğerleri yukarıda.
- Liste kancaları: her ürün için döngü kancaları + `wc_set_loop_prop('name', …)`.

### Task 7: Yapışkan satın alma çubuğu + AJAX ürün formu

- **Çubuk:** `woocommerce_after_single_product`. Asıl formu tetikleyen vekildir. `IntersectionObserver` ile buton görünmeyince açılır.
- **Ürün formu:** `?wc-ajax=pm_add_to_cart` ucuna `FormData` ile gönderilir. Woo form işleyicisi `wp_loaded`'da ekler; uç bildirimleri + mini sepet verisini döner. Hata olursa bildirim gösterilir. "Hemen Al" ise ödeme sayfasına yönlendirir.

### Task 8: Sepet çekmecesi (spec 5D)

- `components/cart-drawer` footer'da basılır; içeriği istemcide `pm_mini_cart` verisinden kurulur (textContent).
- Uçlar `wc-ajax=pm_cart_qty` (key, qty) ve `pm_cart_remove` (key): yalnız POST, aynı kaynak (`Origin`/`Referer` host) kontrolü, Woo cart API'si.
- Öneri şeridi: `pm_mini_cart` verisine `suggest` alanı eklenir. Son eklenen ürünün çapraz satışları → alternatifleri; ücretsiz kargoya kalan tutar > 0 ise fiyatı kalan tutara en yakın, stokta olan 4 ürün öne alınır.

### Task 9: Sepet ve ödeme sayfaları

- Woo klasik şablonları korunur. CSS ile giydirilir; Woo'nun kendi CSS'i bu sayfalardan da kaldırılır.
- Adım göstergesi: Sepet → Ödeme → Tamamlandı (`woocommerce_before_cart` / `woocommerce_before_checkout_form`).
- **Sepet:** ücretsiz kargo çubuğu (`woocommerce_before_cart_table`) + "ücretsiz kargo için şunları da ekleyebilirsin" (`woocommerce_after_cart_table`).
- **Ödeme:** güven kutuları + teslimat ve iade özeti (`woocommerce_review_order_before_payment`).

### Task 10: Favoriler, karşılaştırma, hızlı görünüm

- **REST:**
  - `GET pivomart/v1/products?ids=1,2` → yalnız yayımlanmış ve görünür ürünler, kart HTML'i (sunucuda kaçışlı)
  - `GET pivomart/v1/quick-view/<id>` → özet HTML'i
- **Favoriler sayfası** (`page-wishlist` ya da `[pm_favoriler]` kısa kodu, ID 175'e yerleştirilir): localStorage kimlikleri → REST. Girişli kullanıcıda `user_meta` senkronu (REST + nonce).
- **Hızlı görünüm:** kart göz düğmesi → modal (`dialog`) → galeri + özet + sepete ekle formu (aynı AJAX).

### Task 11: Doğrulama

- Testler, `npm run build`, duman testi.
- Tarayıcıda kontrol: ürün sayfası (masaüstü + mobil), tükendi ürün, sepete ekle → çekmece → sepet → ödeme, filtre ve favori.
- **Kanca denetimi:** `dev/mu/pm-hook-audit.php`, `?pm_audit=1` ile her standart kancaya `<!--hook:ad-->` basar; sıra kontrol edilir.
