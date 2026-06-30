# Ölçeklenebilir Feed İçe Alma (XML Okuma) — Tasarım

Tarih: 2026-06-30
Modül: Tedarikçi Feedleri (apps/web `feeds`, packages/db, ileride apps/worker)

## Amaç
Sistemin **tek feed'de 1M+ ürünü** ve **çok kiracının eşzamanlı** çalıştırmalarını
(Şimdi Çalıştır + zamanlı görevler) sabit bellek ve adil kaynak kullanımıyla
işleyebilmesi. Mevcut akış XML'i tümüyle belleğe parse edip ürünleri web sürecinde
satır satır yazıyor — 1M üründe OOM, eşzamanlılıkta web katmanı çöker.

## Kararlar (onaylandı)
- **Çalışma modeli:** Ayrı worker süreci + **BullMQ (mevcut Redis)**.
- **Dağıtım:** Üretimde ayrı worker konteyneri çalıştırılabilir.
- **Yaklaşım:** **Fazlı**. Önce streaming + batch (Faz 1), sonra worker+kuyruk (Faz 2),
  sonra poll'lü ilerleme (Faz 3).
- **Değişiklik tespiti:** Mevcut `dataHash` ile değişmeyen ürünler yazılmadan atlanır.

## Hedef Mimari (fazlı)
```
[Web/Next]  --enqueue-->  [BullMQ @ Redis]  --consume-->  [apps/worker (N concurrency)]
  (Şimdi Çalıştır/Zamanlı)                                   streaming fetch → SAX parse
  ilerleme: feed_runs satırını POLL  <----- yazar -----      → evaluate → batch bulk upsert
```

---

## FAZ 1 — Streaming parse + toplu bulk upsert (BU SPEC'İN UYGULANACAK KISMI)
Mevcut akış (runEngine + stream route) korunur; çalışma motoru ölçeklenir.

### 1. Streaming XML parse (`saxes`)
- Yeni bağımlılık: **`saxes`** (`fast-xml-parser` streaming desteklemiyor).
- Yeni `apps/web/src/lib/feeds/xmlStream.ts`: `streamProducts(webStream, productTag, onProduct, onBytes?)`.
  - `productTag` = `productNodePath`'in **yaprak etiketi** (ör. `Root.Products.Product` → `Product`).
  - SAX olaylarıyla derinlik takip edilir; ürün etiketine girince o düğümün alt ağacı
    tek bir düz JS nesnesine toplanır, kapanışında `onProduct(obj)` çağrılır ve buffer sıfırlanır.
  - Attribute'lar `@_` öneki ile (mevcut `flatten`/eşleştirme ile uyumlu).
  - Aynı anda en fazla **bir ürün** bellekte → sabit bellek.
- Her ürün nesnesi mevcut `flatten()` (xml.ts) ile `ParsedField[]`'e çevrilir → `evaluateProduct`.

### 2. Streaming indirme
- `fetch(url, { headers })` → `res.body` (web ReadableStream). Parçalar `TextDecoder` ile
  çözülüp `saxes.write(chunk)`'a beslenir; gövde belleğe alınmaz.
- `Content-Length` varsa indirilen bayt / toplam ile yaklaşık % hesaplanır.

### 3. Toplu bulk upsert (`bulkUpsertFeedProducts`)
- `packages/db/src/feeds-products.ts`: `bulkUpsertFeedProducts(tid, inputs: FeedProductInput[])`.
- Tek statement: çok-satırlı
  `INSERT … ON CONFLICT (feed_id, match_value) DO UPDATE SET … , updated_at=now()
   WHERE feed_products.data_hash IS DISTINCT FROM EXCLUDED.data_hash
   RETURNING (xmax = 0) AS inserted`.
- Dönen satırlar: `inserted = sum(xmax=0)`, `updated = returned - inserted`,
  `skipped(unchanged) = batch.length - returned` (dataHash aynı → güncellenmedi).
- Parti boyutu: feed'in **"Parti Boyutu"** alanı (`productBatchSize`, vars. 500–1000).
- **Gerekli migration:** `feed_products` üzerinde `(feed_id, match_value)` **UNIQUE index**
  (ON CONFLICT için). Mevcut veride çakışma yoksa düz unique index; varsa migration
  öncesi dedupe (dev'de boş, sorun yok).

### 4. runEngine yeniden yapısı
- `purge(14g)` → `feed` doğrula → `createFeedRun` → streaming fetch + `streamProducts`.
- Her üründe: `evaluateProduct`; `ready` → buffer'a ekle; buffer `batchSize`'a ulaşınca
  `bulkUpsertFeedProducts` → sayaçları güncelle → **parti başına** `yield progress`
  `{ processed, bytesPct? , lastRef }`. `skip` → event (aşağıdaki cap ile) + skipped++.
- Akış bitince kalan buffer flush; `finishFeedRun` özet; `yield done`.
- Hata (http/parse) → run "error" + event; `finally` ile "running" kalmaz.

### 5. İlerleme (Faz 1)
- Toplam ürün sayısı streaming'de baştan bilinmez. Popup:
  - `Content-Length` varsa **bayt-bazlı %** + "İşlenen: N".
  - yoksa **belirsiz çubuk** + "İşlenen: N".
- Olaylar parti başına gönderilir (1M ayrı UI güncellemesi yok).

### 6. Log şişmesini önleme
- Problem event'leri çalıştırma başına **ilk 500 ile sınırla**; sonrasında yazma.
- `skippedCount` zaten toplamı tutar; 500'den sonrası için tek özet not.

### 7. Kapsam dışı (Faz 1)
- Örnek önizleme (`parseProducts`, limit 20) mapping UI'da olduğu gibi kalır (küçük).
- Worker/kuyruk yok (Faz 2). İlerleme hâlâ stream route ile (Faz 3'te poll'e geçer).

---

## FAZ 2 — Worker + kuyruk (ayrı plan)
- `apps/worker`: BullMQ consumer; web `runFeedPipeline`'ı doğrudan çağırmak yerine
  kuyruğa `{ tenantId, feedId, trigger }` işi atar.
- **Concurrency:** worker başına N; **kiracı-başı eşzamanlılık sınırı** (adalet).
- **Tekil çalıştırma kilidi:** aynı feed iki kez aynı anda çalışmasın (job dedupe / advisory lock).
- Zamanlı görevler kuyruğa iş atar (cron tetikleyici).

## FAZ 3 — Poll'lü ilerleme (ayrı plan)
- Worker ilerlemeyi `feed_runs` satırına (processed/total/lastRef) periyodik yazar.
- Popup uzun stream yerine 1–2 sn'de bir poll eder; uzun HTTP bağlantısı kalkar.

---

## Test (Faz 1)
- `streamProducts` (saxes, saf): parça parça beslenen XML'den doğru ürün nesneleri;
  attribute ve iç içe alanlar; ürün sınırı doğru.
- `bulkUpsertFeedProducts` (testcontainers): insert/update/skip sayımı; dataHash aynı →
  güncellenmez; UNIQUE conflict doğru.
- Mevcut pipeline/transforms/runs testleri yeşil kalır.

## Uçlar / Riskler
- `saxes` kurulumu (bu ortamda `pnpm add` bazen takılıyor → kurulum adımında dikkat).
- Geçersiz/parçalı XML → parse hatası yakalanır, run "error".
- Çok büyük tek ürün düğümü (nadiren) → yine tek-ürün bellek sınırı içinde.
- Bulk upsert'te parti içi **aynı matchValue tekrarı** → "ON CONFLICT ... cannot affect row
  a second time" hatası; parti oluştururken matchValue'ya göre **parti-içi dedupe** (son kazanır).
