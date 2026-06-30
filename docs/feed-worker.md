# Feed Worker (BullMQ)

Ağır feed çalıştırması (XML okuma + ürün yazma) web sürecinde değil, ayrı bir
**worker** sürecinde çalışır. Web yalnızca işi kuyruğa atar; worker tüketir.

## Çalıştırma (geliştirme)
Redis ayakta olmalı (`docker compose up redis`, host portu **6380**).

```bash
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity \
ENCRYPTION_KEY=<base64-32-byte> \
REDIS_URL=redis://localhost:6380 \
pnpm --filter @velocity/web worker
```

(Üretim: aynı komut ayrı bir konteynerde; web ve worker aynı Redis + Postgres'e bağlanır.)

## Ortam değişkenleri
- `REDIS_URL` — varsayılan `redis://localhost:6380`.
- `FEED_WORKER_CONCURRENCY` — worker başına aynı anda işlenecek iş sayısı (vars. 4).
- `FEED_WORKER_PER_TENANT` — kiracı başına eşzamanlı iş sınırı / adalet (vars. 1).

## Davranış
- **Manuel tetikleme:** İşlemler sekmesi → kuyruğa iş → worker işler → popup `feed_runs`'ı poll eder.
- **Zamanlı:** Worker her dakika `cronExpr`'i zamanı gelen aktif-zamanlı feed'leri kuyruğa atar.
- **Adalet/güvenlik:** Global concurrency + kiracı-başı eşzamanlılık geçidi + feed başına
  Redis kilidi (aynı feed iki kez aynı anda çalışmaz).
- **Ölçek:** XML streaming (sabit bellek) + toplu bulk upsert (dataHash ile değişmeyen atlanır).

Tasarım/plan: `docs/superpowers/specs/2026-06-30-scalable-feed-ingestion-design.md`,
`docs/superpowers/plans/2026-06-30-scalable-feed-ingestion-phase2.md`.
