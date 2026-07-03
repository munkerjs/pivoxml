# Veri Kazıma (Rakip Fiyat Takibi) & Repricing — Tasarım

Tarih: 2026-07-03
Durum: Tasarım (onaylandı)

## Problem / Amaç

Rakip/hedef sitelerdeki fiyat ve stok değişimlerini takip edip, bizim yayınladığımız ürünle
eşleştirerek rakibe göre otomatik fiyatlandırma (repricing) yapmak. Örnek kural: "en düşük rakip
etkin fiyatının %5 altına in — ama minimum marjın altına asla."

Rakip fiyat izleme **düşük hacimli** bir iştir (yalnızca sattığımız ürünlerin belirli rakip
linkleri, günde birkaç kez), bu yüzden **ücretsiz kendi scraping** altyapısı gerçekçidir.

## Onaylanan kararlar

1. **Motor ücretsiz + kademeli:** önce HTTP + CSS/XPath (cheerio) dener; fiyat JS ile geliyorsa
   (selector boş dönerse) kendi **Playwright headless** yedeğine düşer. Bright Data (ücretli) kullanılmaz.
2. **Yapılandırılabilir User-Agent:** target başına UA seçilebilir. Presetler: gerçek Chrome masaüstü
   (varsayılan), **Googlebot**, Bingbot, özel. Çoğu site Googlebot'a SEO için tam içerik sunar →
   bloklanmayı azaltır.
3. **Selector site başına:** her rakip site için bir selector seti (bir kez tanımla, o sitenin tüm
   ürün URL'lerinde kullan). Alanlar: marka, breadcrumb kategori, fiyat, indirimli fiyat, SKU, stok.
4. **Eşleştirme elle:** kullanıcı ürün detayında rakip ürün URL'lerini elle girer (%100 doğru).
5. **Repricing otomatik:** kural tetiklenince fiyat anında hesaplanıp MSC'ye yazılır ve mevcut canlı
   senkronla sitelere gider. **Zorunlu minimum marj tabanı** — asla maliyet/min-marj altına inmez.

## Veri modeli (yeni tablolar)

### `scrape_targets`
Rakip site kaydı + selector seti + zamanlama.
- `id`, `tenant_id`
- `name`, `base_url`, `active` bool
- `user_agent_preset` enum: `chrome` | `googlebot` | `bingbot` | `custom`; `user_agent_custom` text (preset=custom ise)
- Selector alanları (her biri değer + tip): `brand_sel`, `brand_type`; `breadcrumb_sel`,`breadcrumb_type`;
  `price_sel`,`price_type`; `sale_price_sel`,`sale_price_type`; `sku_sel`,`sku_type`; `stock_sel`,`stock_type`.
  Tip enum `selector_type`: `css` | `xpath`.
- `cron` text (feed cron desenini yeniden kullanır); `schedule_active` bool; `last_run_at`; `health` enum: `ok`|`failing`
- created/updated

### `competitor_links`
Bir MSC ↔ rakip ürün URL (bir üründe birden çok link).
- `id`, `tenant_id`, `msc_id` → master_stock_cards (cascade), `target_id` → scrape_targets (cascade)
- `url` text
- `last_price` numeric, `last_sale_price` numeric, `last_stock` text, `last_scraped_at`, `last_error` text
- benzersiz (`msc_id`, `url`)

### `competitor_observations`
Her başarılı çekimin fiyat geçmişi (grafik + değişim tespiti).
- `id`, `tenant_id`, `link_id` → competitor_links (cascade)
- `price` numeric, `sale_price` numeric, `stock` text, `brand` text, `category` text, `sku` text
- `scraped_at` timestamp
- index (`link_id`, `scraped_at`)

### `repricing_rules`
Rakip fiyatına göre fiyatlandırma kuralları.
- `id`, `tenant_id`, `name`, `is_active` bool, `priority` int
- **Kapsam:** `scope` enum `all` | `brand` | `category` (+ `scope_value`) — hangi ürünlere uygulanır.
- **Aksiyon:** `effect_type` enum `percent_below` | `fixed_below`; `effect_value` numeric (rakip − %X / − Y₺).
- **Marj tabanı:** `min_margin_pct` numeric (taban = net maliyet × (1 + min_margin_pct/100)).
- **Referans:** en düşük rakip **etkin** fiyatı (indirimli varsa o).

### `master_stock_cards` (ek kolonlar — reprice override)
- `reprice_price` numeric (KDV-hariç, TRY) — aktif repricing sonucu; null = repricing yok.
- `reprice_rule_id` uuid null; `reprice_updated_at` timestamp null.

RLS: yeni tablolar `0000_rls.sql` FOREACH dizisine eklenir.

## Scraper motoru

- Worker'da yeni BullMQ kuyruğu (mevcut feed worker desenini kopyalar) + cron zamanlayıcı (mevcut
  `listScheduledFeeds` mantığının eşdeğeri: `listScheduledTargets`). Manuel "Şimdi Çek" de var.
- **Fetch katmanı (`lib/scraper/fetch.ts`):** `fetchHtml(url, userAgent)` → HTTP GET (nazik gecikme,
  timeout, UA header). Boş/eksik fiyat → `fetchHtmlHeadless(url, userAgent)` (Playwright) yedeği.
- **Ayıklama (`lib/scraper/extract.ts`):** SAF fonksiyon — `extract(html, selectors)` cheerio (CSS) +
  xpath (`xpath` + `xmldom` veya cheerio-xpath) ile alanları çıkarır; fiyatı normalize eder
  (`"1.234,56 ₺"` → `1234.56`), stoğu boolean/string olarak yorumlar. Birim testlerle kaplanır.
- **İş akışı (worker):** target'ın linklerini çek → her URL için fetch+extract → observation yaz +
  competitor_links.last_* güncelle → değişen linkler için repricing değerlendir.

## Repricing motoru

- **Saf çözücü (`lib/scraper/reprice.ts`, TDD):** `computeReprice({ competitorEffective, netCostTRY,
  currentSalePrice, effectType, effectValue, minMarginPct })` → yeni satış (KDV-hariç) veya null.
  - hedef = `percent_below ? comp × (1 − X/100) : comp − Y`
  - taban = `netCostTRY × (1 + minMarginPct/100)`
  - `currentSalePrice` = MSC'nin normal (repricesiz) satış fiyatı. Hedef zaten `currentSalePrice`'a
    eşit/üstündeyse (rakip bizden pahalı) → **null** (indirime gerek yok, normal fiyat kalsın).
  - aksi halde sonuç = `max(hedef, taban)`.
- **Uygulama:** worker, eşleşen kural + en düşük rakip etkin fiyatıyla `computeReprice` çağırır;
  sonuç MSC.`reprice_price`'a yazılır (+ rule_id, updated_at) → `syncPublishedPricesFor` tetiklenir.
- **Fiyat yoluna bağlanış:** `publishCore.channelExVatPrice` genişletilir — MSC.`reprice_price` doluysa
  ve tabanı geçiyorsa onu baz alır (fiyat kuralları yine üstüne uygulanır); yoksa mevcut cost+marj.
- **Geri dönüş:** rakip stok yok / link hata / rakip fiyat bizim normalin üstünde → `reprice_price = null`
  → otomatik normal fiyata döner (bir sonraki senkron/scrape).

## UI

- **Rakip Fiyat Takibi sayfası** (Fiyat Kuralları menüsü altında): scrape_targets grid (ad, base URL,
  UA, sağlık, son çekim) + ekle/düzenle formu (selector seti + tip + UA preset + cron) + "Şimdi Çek".
- **Repricing Kuralları** (aynı sayfada ya da alt sekme): kapsam + aksiyon + min marj.
- **Ürün detayında "Rakip Fiyatları" tabı:** rakip linkleri ekle/sil, her link için son fiyat +
  fiyat geçmişi mini grafiği + "bizim fiyat vs rakip" farkı; aktif reprice override rozeti.

## Hata yönetimi

- Selector boş/kırık → o alan yakalanamadı işaretlenir, `last_error` + bildirim; **eski fiyat korunur,
  asla 0/boşla repricing yapılmaz.**
- Blok/timeout → tekrar dene; sürekli başarısız target `health='failing'` + bildirim.
- Playwright yedeği yoksa/başarısızsa link hataya düşer, repricing atlanır.

## Test

- `extract` ve `computeReprice` saf → vitest birim testleri (fiyat normalizasyon, marj tabanı, geri
  dönüş senaryoları). Fetch/worker entegrasyonu manuel duman testi.

## Mevcut sisteme dokunuşlar

- `publishCore`: reprice override'ı fiyat hesabına ekle (tek nokta).
- Worker: yeni scraper kuyruğu + cron.
- Menü: "Rakip Fiyat Takibi".
- MSC detay: "Rakip Fiyatları" tabı.

## Kapsam dışı (v1 → sonraki faz)

- Otomatik URL keşfi (rakip sitede arama ile eşleştirme).
- Rakip görsel/başlık benzerlik kıyası.
- Çoklu para birimi rakip; rakip marka/kategori tabanlı gelişmiş analitik.
- Proxy/IP rotasyonu (ücretsiz kapsam dışı; gerekirse ileride).
