# Ürün kartı ve ürün sayfası görünürlük ayarları + yeni kart tasarımları

Onay: kullanıcı 2026-10-31 ("Bence uygun"). İlke: her yeni ayarın varsayılanı bugünkü görünümle birebir aynı (Lider ve faksfotokopi değişmez).

## Ürün kartı (Pivomart → Ürün kartı ve liste)
Yeni Settings anahtarları (`card.*`, düz):
| Anahtar | Tür | Varsayılan | Etki |
|---|---|---|---|
| show_sku | toggle | false | "Kod: …" satırı |
| show_barcode | toggle | false | "Barkod: …" (`_vst_gtin` → Woo GTIN → `_barcode`/`_ean`) |
| show_excerpt | toggle | false | kısa açıklama (düz metin) |
| excerpt_lines | number 1–3 | 2 | satır kırpma |
| show_cat | toggle | false | birincil kategori bağlantısı (ad üstünde) |
| show_tax | toggle | false | fiyat yanında "KDV dahil" |
| show_stock | toggle | false | "Stokta" / "Son N ürün" / "Tükendi" |
| show_ship | toggle | false | "N iş günü içinde kargoda" (pm_product_lead_days, stoktaysa) |
| show_wish | toggle | true | favori düğmesi |
| show_compare | toggle | true | karşılaştır düğmesi (compare.enabled ayrıca gerekli) |
| cart_btn | select always/hover/off | always | sepete ekle: her zaman / üzerine gelince (dokunmatikte her zaman) / gizle |
| title_lines | number 1–3 | 2 | ad satır sayısı |
| ratio | select 1/4-5/4-3 | 1 | görsel oranı |
| badge_sale/new/low_stock/free_shipping/best_seller/price_drop | toggle | true | rozetler ayrı ayrı |
Mevcut: show_brand, qty, quick_view, second_image, rating.

Uygulama: `pm_card_data()` ek alanlar; `parts/card.php` koşullu bloklar; kart sınıfları `pm-card--cb-hover`, CSS değişkenleri `--pm-ct-lines`, `--pm-cx-lines`, `--pm-cratio` (ul.products üzerinde değil, kart üzerinde inline style yerine gövde sınıfı/`:root` değişkeni — tek kaynak: `pm_card_vars()` head'de `:root{}` olarak).

## Yeni kart tasarımları (component.json variants + panel çizimleri)
- centered — ortalı metin, tam genişlik düğme.
- icons — sepete ekle/favori/karşılaştır/hızlı bakış görsel üstünde ortada (hover); gövdede düğme yok. Dokunmatikte simgeler görselin altında sağda hep görünür.
- slide — "Sepete ekle" çubuğu görselin altından yukarı kayar (hover); dokunmatikte gövdede normal.
- expand — üzerine gelince kart aşağı genişler (kısa açıklama + adet + sepete ekle mutlak panelde); dokunmatikte normal akış.
Düğme yeri `pm_card_buy_html()` ile tek kaynaktan üretilir; varyanta göre medya üstüne (icons/slide) ya da gövdeye basılır.

## Ürün sayfası (Pivomart → Ürün sayfası)
`product.*`: show_brand, show_sku, show_barcode(false), show_excerpt, show_meta (Woo alt bilgi: kod/kategori/etiket/marka), show_tax, show_stock, show_cutoff, show_actions, act_wish, act_compare, act_share, act_whatsapp, show_trust — hepsi varsayılan true (barkod false).
Uygulama: `pm_part_on()` bu adları `product.show_*`'tan okur; özet kancaları (excerpt 20, meta 40) koşullu kaldırılır.

## Test
- Birim: yok (görünüm); `npm test` + smoke; yerelde tüm ayarlar açık/kapalı ekran görüntüsü (masaüstü+mobil), varsayılanla Lider öncesi/sonrası HTML karşılaştırması (kart içeriği değişmemeli).
