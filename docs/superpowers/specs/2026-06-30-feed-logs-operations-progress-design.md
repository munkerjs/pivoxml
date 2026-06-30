# Feed Loglama + İşlemler (Manuel Tetikle) + Canlı İlerleme — Tasarım

Tarih: 2026-06-30
Modül: Tedarikçi Feedleri (apps/web `feeds`, packages/db)

## Amaç
Her XML çalıştırma döngüsünün olaylarını loglamak (14 gün saklama), feed'e bir
**Loglar** sekmesi eklemek; ayrıca bir **İşlemler** sekmesinde paket özelliği
"Manuel Tetikle" varsa XML'i okuyup ürünleri getiren, **canlı ilerleme
popup'ı** (o an okunan ürün + 0–100 progress bar) gösteren manuel tetikleme
sağlamak. Zamanlanmış görevlerden bağımsız çalışır.

## Kararlar (onaylandı)
- **Log detayı:** Özet + sadece sorunlular. Her çalıştırma 1 özet satırı; yalnızca
  atlanan/hatalı ürünler detay olarak loglanır.
- **"Şimdi Çalıştır":** Ürün Havuzu'ndan kaldırılır, İşlemler sekmesine taşınır.
- **Paket kilidi:** İşlemler sekmesi görünür ama özellik yoksa kilitli (upsell).
- **Loglar kapsamı:** feed-bazlı (feed sekmesi altında).
- **İlerleme:** canlı; o an okunan ürün gösterilir.

## A. Paket özelliği & kilit
- `packages/db/src/catalog.ts` → `MODULES`'e `{ key: "manual_trigger", label: "Manuel Tetikle" }`.
- Yeni helper `tenantHasModule(tid, moduleKey)`: aktif abonelik (`getActiveSubscription`)
  → paket `modules` dizisinde mi.
- İşlemler sekmesi her zaman görünür. Özellik yoksa: kilit ikonu + "Paketinizde bu
  özellik yok" mesajı; Manuel Tetikle butonu pasif.

## B. Loglama şeması (RLS'li)
`feed_runs`:
- id, tenantId, feedId, trigger ("manual"|"scheduled"), status ("running"|"success"|"error"),
  startedAt, finishedAt, readCount, insertedCount, updatedCount, skippedCount,
  errorCount, errorMessage (text|null).

`feed_run_events` (yalnızca sorunlular):
- id, tenantId, runId (→ feed_runs, onDelete cascade), feedId,
  level ("warn"|"error"),
  type ("skipped_no_match"|"skipped_rule"|"skipped_no_value"|"mapping_failed"|"http_error"|"parse_error"|"error"),
  productRef (text|null — matchValue/ad), message, createdAt.

RLS: her iki tablo da `0000_rls.sql` FOREACH dizisine eklenir.

**14 gün retention:** `purgeFeedRunsOlderThan(tid, days=14)` — her çalıştırma başında
çağrılır (cascade ile event'ler de silinir). Loglar grid sorgusu da son 14 günle sınırlı.

## C. Pipeline → akış (generator)
`runActions.ts` içindeki tek-seferlik döngü, `runFeedPipeline(tid, feedId, trigger)`
**async generator**'ına taşınır:
- fetch + parse (hata → run "error" + http_error/parse_error event, yield error, return).
- toplam = products.length; run kaydı "running" oluşturulur.
- her üründe: map/rules/finance/upsert; sonuç sayaca işlenir; atlanan/hata olursa
  `feed_run_events` yazılır; `yield { index, total, currentRef, counts }`.
- bitişte run özeti güncellenir (status success/error, finishedAt, sayaçlar).
Mevcut `runFeedNow` bu generator'ı sonuna kadar tüketen ince wrapper olur.

## D. Canlı ilerleme (route handler + popup)
- `app/(with-layout)/feeds/[id]/run/route.ts` (POST): `ReadableStream` ile NDJSON
  satırları: `{type:"progress",index,total,currentRef}` … `{type:"done",summary}` /
  `{type:"error",message}`. Manuel tetikleme yalnızca paket özelliği varsa çalışır
  (yoksa 403).
- İşlemler sekmesi: **Manuel Tetikle** butonu → Modal popup → `fetch` stream okur →
  progress bar (index/total) + "Okunan: <ürün>" canlı → bitince özet (eklendi/
  güncellendi/atlandı/hata) + "Loglar" sekmesine link.
- Neden route handler: server action stream edemez; canlı ürün + 0–100 için tek
  temiz yol budur.

## E. Sekmeler
- `FeedTabs` → **İşlemler** ve **Loglar** eklenir.
- Ürün Havuzu'ndaki "Şimdi Çalıştır" butonu kaldırılır (İşlemler'e taşınır).
- **Loglar** sekmesi: `feed_runs` listesi (zaman, tetikleyen, durum, okunan/eklendi/
  güncellendi/atlandı/hata) grid (arama+sıralama). Bir run'a tıklanınca o run'ın
  `feed_run_events` detayları (modal/alt-grid).

## F. Testler
- DB (testcontainers): feed_runs + feed_run_events CRUD; `purgeFeedRunsOlderThan(14)`
  eski kayıtları (ve cascade event'leri) siler, yeni olanları korur; RLS izolasyonu.
- Pipeline (saf/db'siz ayrıştırılabilen kısım): verilen XML+mapping ile doğru
  sayaçlar ve doğru sorun-event tipleri üretilir.

## Hata/uç durumlar
- HTTP/parse hatası → run "error" + ilgili event; popup hata gösterir.
- Stream ortada koparsa `finally` ile run "running" kalmaz (status/finishedAt set).
- Paket özelliği yoksa route 403; UI butonu zaten pasif.

## Kapsam
Üç parça (loglama, İşlemler/manuel tetikleme, canlı ilerleme) tek tutarlı çalıştırma
akışında birleşir; tek implementasyon planı yeterli.
