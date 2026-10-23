# Rekabet Analizi (Ürünler › Rekabet Analizi) — Tasarım

Tarih: 2026-10-23 · Durum: taslak, kullanıcı onayı bekliyor

## Amaç

Tenant'ın tedarikçi feed'lerindeki **tüm ürün havuzunu** birbiriyle kıyaslamak. Hedef, aynı ürünü satan tedarikçileri bulup **en uygun net maliyetli tedarikçiyi** göstermek. Ürünlerin SKU'su, barkodu ya da adı birebir tutmasa da eşleşme bulunabilmeli. Örnek: Casio DX-120ST farklı tedarikçilerde farklı ad ve barkodla geçiyor.

**Bu sürüm yalnız analizdir.** Ürün kartına, kaynağa ya da fiyata dokunmaz. "Bu tedarikçiye geç" ve "en ucuzdan otomatik al" sonraki sürümde gelecek.

## Kararlar

| Konu | Karar |
|---|---|
| Kapsam | Tüm havuz: her feed ürünü, diğer tedarikçilerin ürünleriyle kıyaslanır. Ürün kartı olup olmaması fark etmez; kartı olanlar listede işaretlenir. |
| Fiyat esası | XML'den gelen **net maliyet**: `price_converted` (TL, KDV hariç) × feed iskontoları (feed'de iskonto açıksa), en yakın kuruşa yuvarlanır. |
| Aksiyon | Yok. Yalnız analiz, eşleşme onayı ve reddi. |
| Aynı tedarikçi | Aynı feed içindeki kopyalar kıyaslanmaz; yalnız farklı tedarikçiler arası. |
| Stoksuz tedarikçi | Listelenir ama varsayılan olarak "en uygun" sayılmaz. Bir filtre/anahtar ile dahil edilebilir. |

Mevcut veri (prod, 2026-10-23): 6 feed, ~127 bin aktif ürün. Normalize barkodu en az 2 tedarikçide geçen 6.231 ürün var.

## Eşleştirme

Eşleştirme katmanlıdır. Her katman bir **çift** (feed ürünü A ↔ feed ürünü B, farklı tedarikçi) için puan ve gerekçe üretir.

1. **Barkod (kesin).** GTIN'ler boşluk ve baştaki sıfırlar atılarak normalize edilir ve eşitliğine bakılır (`sameGtin`). Güven = kesin.
2. **Model kodu + marka (güçlü).** Ad, MPN ve SKU'dan model kodu adayları çıkarılır:
   - Hem harf hem rakam içerir, en az 4 karakterdir.
   - Tire, boşluk, nokta ve büyük-küçük harf farkı yok sayılır (`DX-120ST` = `dx120st`).
   - Ortak bir kod **ve** uyumlu marka (aynı ya da biri boş) varsa güçlü eşleşme sayılır.
3. **İsim benzerliği (aday).**
   - Türkçe normalizasyon uygulanır: küçük harf, ı/i, "12'li / 12 Li / 12 adet" → `12li`, birimler (mm, cm, ml, gr, mt, lt).
   - Aday üretimi `pg_trgm` benzerliğiyle yapılır, marka uyumu şartıyla, ürün başına en iyi K aday.
   - Puan, kelime ve trigram benzerliğinin ağırlıklı toplamıdır.
4. **Ret kuralları (her katmanda; barkod hariç).**
   - **Sayı çelişkisi:** adet/paket (12li ↔ 24lü), ölçü (0.5 mm ↔ 0.7 mm), kapasite/ağırlık farklıysa → ret.
   - **Renk çelişkisi:** iki adda farklı renk sözcüğü varsa → ret.
   - **Fiyat makulluğu:** net maliyet oranı 3 katı aşıyorsa → "şüpheli". Gruba katılmaz, AI'a gider.
5. **AI hakemi (gri bölge).**
   - İsim puanı orta aralıktaysa (eşikler testle ayarlanır) ya da fiyat şüphesi varsa çift, hesabın metin rotasıyla değerlendirilir; önce ücretsiz modeller denenir.
   - İkili soru sorulur: "aynı ürün mü?". Cevap evet/hayır + kısa gerekçe.
   - Sonuç kalıcı saklanır, aynı çift bir daha sorulmaz.
   - Ürün başına AI çağrısı sınırlıdır.
6. **Kullanıcı kararı.** Detayda "Doğru eşleşme" ya da "Yanlış" seçilir. Bu karar her otomatik sonucun önüne geçer; reddedilen çift bir daha eşleşmez.

### Gruplama

- Kabul edilen kenarlardan bağlı bileşenler (union-find) çıkarılır. Kabul edilenler: barkod, model kodu, AI-evet ve kullanıcı onayı.
- Zincirleme hatası korunur: A~B ve B~C iken A ile C arasında sayı/renk çelişkisi varsa grup bölünür ve zayıf kenar düşer.
- Her grupta tedarikçi başına **en ucuz** üye temsilci olur. Grup metrikleri: tedarikçi sayısı, en düşük / ortalama / en yüksek net maliyet, makas %, en uygun tedarikçi, güven (gruptaki en zayıf kenar).

## Veri modeli (migration, RLS'li)

- `competition_terms(feed_product_id PK, tenant_id, supplier_id, norm_name, brand_norm, codes text[], nums text[], colors text[], net_cost, stock, updated_at)`
  - Normalize terimler worker'da TS ile üretilir.
  - İndeksler: GIN `gin_trgm_ops` (`norm_name`), GIN (`codes`).
- `competition_links(tenant_id, a_id, b_id, score, method, reasons jsonb, status, decided_by, updated_at)`
  - `method`: `gtin | model | name | ai`
  - `status`: `auto | ai_yes | ai_no | confirmed | rejected`
  - Kural: `a_id < b_id`, benzersiz.
- `competition_groups(id, tenant_id, title, brand, category, image, supplier_count, min_cost, avg_cost, max_cost, spread_pct, best_feed_product_id, confidence, has_msc, updated_at)` ve `competition_group_members(group_id, feed_product_id, net_cost, stock, is_best)`
  - Her turda yeniden yazılır.

## Worker

- Yeni kuyruk: `competition-runs`. Tenant başına tek iş; deploy kuyruk kontrol listesine eklenir (CLAUDE.md).
- Tetikleyiciler:
  - Bir feed turu bitince (dakikalar içinde birleştirilerek) **artımlı** tur: yalnız değişen veya yeni ürünlerin terimleri ve kenarları.
  - Gece **tam** tur.
  - Sayfadaki "Şimdi analiz et" butonu.
- Adımlar:
  1. Terimler upsert edilir (`data_hash` değişmeyen atlanır).
  2. Aday çiftler üretilir (barkod / kod / trgm).
  3. Puanlanır, ret kuralları uygulanır.
  4. Gri bölge AI'a gönderilir (sınırlı).
  5. Gruplar yeniden kurulur.
  6. İlerleme Redis'e yazılır; sayfada canlı gösterilir.

## Sayfa: `/msc/competition`

- **Üst kartlar:**
  - birden çok tedarikçide bulunan ürün sayısı
  - ortalama makas
  - "en ucuz tedarikçi senin kullandığından ucuz" olan kart sayısı ve toplam fark
  - son analiz zamanı
- **Grid** (arama + sıralama + sayfalama, mevcut DataGrid deseni):
  - ürün (görsel + ad), marka, kategori
  - tedarikçi sayısı
  - **en uygun tedarikçi + net maliyet**
  - en yüksek
  - makas %
  - güven rozeti (Kesin / Güçlü / AI / Onaylı)
  - kartın varsa şu anki tedarikçin ve fark
- **Filtreler:** tedarikçi, marka, kategori, güven, en az makas %, "yalnız kartı olanlar", "yalnız şu anki tedarikçimden ucuzu olanlar", stoksuzları dahil et.
- **Detay** (popup):
  - tedarikçi başına satır: ad, SKU/barkod, liste fiyatı ve para birimi, kur, iskontolar, **net maliyet**, KDV, stok, son güncelleme, fiyat geçmişi mini trendi
  - min / ort / max, makas
  - her eşleşmenin **gerekçesi**: "barkod aynı", "model kodu DX120ST + marka Casio", "AI: … ", "Onaylandı"
  - üye başına **Doğru / Yanlış** butonları

## Test

- Saf fonksiyonlar için birim test:
  - normalizasyon
  - model kodu çıkarma
  - sayı/renk çelişkisi
  - puanlama
  - gruplama ve zincir bölme
  - net maliyet
- Örnek ürün adları gerçek havuzdan alınır:
  - "Casio DX-120ST" varyantları
  - "Kraf Kids Pastel Boya 12 Li" ↔ "24 Lü" (ret)
  - "Mutlusan 2li Grup Priz"
- Prod'da salt-okunur deneme: eşik ayarı için 200 çiftlik örnek elle kontrol edilir.

## Kapsam dışı (sonraki sürüm)

- Tedarikçi değiştirme ve kartı otomatik en ucuzdan besleme.
- Harici rakip siteler (bu, mevcut Rakip Fiyat Takibi'nin işi).
