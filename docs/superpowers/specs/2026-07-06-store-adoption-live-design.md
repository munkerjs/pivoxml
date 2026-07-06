# Mağaza Devralma — Canlı Faz (Faz 2: Bağlama) Tasarımı

**Tarih:** 2026-07-06 · **Önkoşul:** Devralma kuru-çalışma taraması (Faz 0-1, tamam)

## Amaç

"Mevcut Mağaza" olarak eklenen bir WooCommerce sitesindeki, havuzla eşleşen ürünleri
**yeni ürün açmadan / kopya oluşturmadan** Velocity'den yönetilir hale getirmek.
Faz 2 **siteye hiçbir şey yazmaz** — yalnız bizim DB'de MSC + yayın bağı kurar.

## Kullanıcı Kararları (2026-07-06)

1. **Fiyat davranışı: mevcut site fiyatı korunur.** Devralınan her ürünün MSC fiyat
   ayarı, motorun mevcut site fiyatını üretmesini sağlayacak şekilde geriye hesaplanır.
   İleride senkron açılsa bile fiyat değişmez; marj değişikliği ayrı ve bilinçli bir
   adımdır (Faz 3).
2. **Kapsam: ikisi de.** "Tümünü Devral" (şüpheli eşleşmeler hariç) + grid'de seçilenleri
   devral. Şüpheli = marj >%500 veya net maliyet ≈ ₺0 (tarama bayrağı) — asla otomatik
   devralınmaz, ancak elle seçilirse devralınabilir (kullanıcı bilinçli karar vermiştir).

## Veri Akışı (devralınan ürün başına)

Kaynak: `channel_reconcile_items` (son tarama satırları; `matched=true`).

1. **Feed ürünü çöz:** `feed_products` içinde `status=true and match_value = sku` olan
   kayıtlardan **en ucuz net maliyetli** olan (taramayla aynı kural).
2. **MSC tekilliği:** `master_stock_cards.source_feed_product_id = feedProduct.id` olan
   MSC varsa **onu kullan** (yeni açma). Yoksa `bulkCreateMscFromProducts` ile oluştur
   (isim/SKU/barkod/maliyet/iskonto/KDV feed'den).
3. **Fiyat geri-hesabı (mevcut fiyatı koru):**
   - Hedef net satış = kanal `pricesTaxInclusive` ise `woo_price / (1 + kdv/100)`,
     değilse `woo_price`.
   - MSC'ye `marginType = "fixed"`, `marginValue = hedefNet − netMaliyet` yazılır
     (motorun percent/multiplier ara adımlarından bağımsız, birebir fiyat korunur).
   - `woo_price` yoksa (fiyatsız ürün) marj boş bırakılır; senkronda fiyat alanı
     zaten kapalı olduğundan risk yok.
4. **Yayın bağı:** `msc_publications` upsert — `mscId + channelId` (unique) ile:
   - `wooProductId = reconcile.wooId` (mevcut ürüne bağ; publishCore update-only çalışır)
   - `status = "published"` (ürün sitede zaten yayında)
   - **`updateFields = []`** — hiçbir alan senkron edilmez (Faz 2 = sıfır yazım garantisi;
     `null` "hepsi" demek olduğundan boş dizi ZORUNLU).
5. **İşaretleme:** `channel_reconcile_items.adopted_msc_id` (yeni kolon, uuid null)
   doldurulur → grid'de "Devralındı" rozeti + Ürünler sekmesinde MSC linki (mevcut
   `getProductMscMap` zaten wooProductId üzerinden bulur, ek iş yok).

### Idempotency & tekrar çalıştırma

- `adopted_msc_id` dolu satırlar atlanır.
- `msc_publications` (mscId, channelId) unique — tekrar devralmada upsert/skip.
- Aynı feed ürününe bağlı birden çok Woo ürünü (aynı SKU iki kez sitede) → ikisi de
  aynı MSC'ye bağlanamaz (unique mscId+channelId); ikincisi "atlandı: aynı MSC bu
  kanalda zaten bağlı" olarak raporlanır.

### Geri alma

"Devralmayı Geri Al" (kanal bazında): bu kanalda **devralmayla oluşturulan** yayın
bağlarını siler ve `adopted_msc_id`'yi temizler. Devralmada **oluşturulan** MSC'ler
(başka yayını yoksa) silinir; devralmadan **önce var olan** MSC'lere dokunulmaz.
Ayrım için `msc_publications`'a kolon eklemek yerine: geri alma, `adopted_msc_id`
listesindeki MSC'lerden yalnız `source_feed_product_id` eşleşen ve tek yayını bu kanal
olanları siler. Siteye hiçbir istek atılmaz.

## Çalıştırma Modeli

Tarama ile aynı desen: **istemci-güdümlü partiler** (worker'a bağımlılık yok).
`adoptBatch(channelId, { onlySelected?: ids[] })` server action'ı her çağrıda ~200 satır
işler; UI ilerleme çubuğu + "Durdur". Sonunda özet: devralınan / MSC oluşturulan /
mevcut MSC'ye bağlanan / atlanan (+neden).

## UI (Devralma sekmesi)

- Tarama özeti altına **"Devralma" bölümü**: durum kartları (Devralındı / Bekleyen /
  Şüpheli-hariç) + `Tümünü Devral (şüpheli hariç)` ve `Seçilenleri Devral` butonları.
- Grid'e checkbox seçimi (DataGrid mevcut seçim düzeni) + "Devralındı" rozeti +
  `Devralındı` filtresi.
- Onay modalı: "X ürün devralınacak. Siteye hiçbir veri yazılmaz; ürünler Velocity'de
  yönetilir hale gelir. Fiyatlar mevcut haliyle korunur."

## Faz 3 (bu spec'in kapsamı DIŞI — ayrı spec)

Devralınan ürünlerde kontrollü fiyat/stok senkronu: yayın `updateFields` toplu aç/kapa,
marj değişikliği önizlemesi (mevcut → yeni fiyat tablosu), 10'luk test partisi, toplu
uygulama, olay logu. Rakip repricing kuralları devralınan ürünlere ancak Faz 3 sonrası
uygulanır.

## Test Planı

1. **Birim:** fiyat geri-hesabı (KDV dahil/hariç, iskontolu maliyet, fiyatsız ürün),
   idempotency (ikinci çalıştırma 0 değişiklik), aynı-SKU-iki-Woo-ürünü çakışması.
2. **Entegrasyon (gerçek DB, siteye yazmadan):** 100 satırlık örneklem devral →
   `msc_publications` sayısı/`wooProductId` doğruluğu; MSC fiyat motoru çıktısı ≈
   `woo_price` (±1 kuruş); geri al → tablolar eski haline döner.
3. **Sıfır-yazım kanıtı:** adoption kodunda `wooRequest` çağrısı YOK (statik kontrol) +
   çalıştırma sırasında Woo istek sayacı 0.

## Riskler

- **Yanlış eşleşme devralınırsa:** şüpheliler otomatik kapsam dışı; ayrıca geri alma var.
- **KDV oranı feed'de yanlışsa** geri-hesap net'i kayar — ama `updateFields=[]` olduğu
  sürece siteye etkisi yok; Faz 3 önizlemesinde yakalanır.
- **19k satır tek işlem:** parti başına ~200 satır + upsert; tarama 19k'yı sorunsuz
  işledi, aynı desen.
