# Uyumlu Ürünler — Yapay Zeka Eşleştirme Uygulama Planı

> Tasarım: `docs/superpowers/specs/2026-10-31-uyumlu-urunler-ai-design.md`. Yürütme: bu oturumda inline.

**Hedef:** Kategori haritası (AI önerir, kullanıcı onaylar) → cihaz başına aday seçimi → AI yalnız adaylardan seçer →
öneriler mevcut onay kuyruğuna (`compat_groups/items`, `source='ai'`).

**Mimari:** saf çekirdek `lib/compat/ai.ts` (test edilir) + db modülü `packages/db/src/compat-ai.ts` + worker işi
`lib/compat/aiRun.ts` (kuyruk `compat-ai-runs`, tekrar-güvenli) + panel sekmesi `msc/compatibility/AiPanel.tsx`.

## Dosya haritası

| Dosya | Sorumluluk |
|---|---|
| `packages/db/migrations/0179_compat_ai.sql` + journal | 3 tablo + RLS |
| `packages/db/src/schema/compat.ts` | `compatCategoryMap`, `compatAiScans`, `compatAiState` |
| `packages/db/src/compat-ai.ts` | harita CRUD, kategori sayıları, cihaz/havuz kartları, tarama kayıtları, AI grup yazımı, ayar/durum |
| `packages/db/src/compat.ts` | `listCompatGroups` → `source` filtresi |
| `apps/web/src/lib/compat/ai.ts` (+ `ai.test.ts`) | `normalizeKindKey`, `cleanLabel`, `buildMapPrompt`/`parseMapPairs`, `pickCandidates`, `buildScanPrompt`/`parseScanPicks`, `scanHash` |
| `apps/web/src/lib/compat/aiQueue.ts` | kuyruk + dedup + Redis ilerleme |
| `apps/web/src/lib/compat/aiRun.ts` | `runCompatAi(job)`: `map` ve `scan` modları |
| `apps/web/worker/index.ts` | Worker (concurrency 1, maxStalledCount 1) + gece zamanlayıcı |
| `apps/web/src/app/(with-layout)/msc/compatibility/aiActions.ts` | sunucu eylemleri |
| `.../compatibility/AiPanel.tsx` | ayarlar, harita tablosu, tahmin + tara, ilerleme |
| `.../compatibility/CompatibilityView.tsx` | üst sekme (Öneriler / Yapay Zeka), kaynak filtresi, AI rozeti, AI tür başlığı |
| `CLAUDE.md` | özellik haritası + deploy istisnası |

## Görevler

1. **Saf çekirdek (TDD)** — `ai.test.ts` önce:
   - `normalizeKindKey("etiket")` → `"label"`; `("Süpürge Torbası")` → `"ai-supurge-torbasi"`.
   - `cleanLabel` "orijinal"/"%100"/"en iyi"/"en ucuz" söker, 80 karakter.
   - `parseMapPairs`: aralık dışı/eşit d=s/yinelenen çift atılır; başlık temizlenir.
   - `pickCandidates`: havuz ≤ max → hepsi (cihazın kendisi hariç); büyük havuzda marka+kod eşleşen öne, skor 0 olan elenir.
   - `parseScanPicks`: aralık dışı/yinelenen numara atılır, güven < 60 elenir, gerekçe 200 karakter.
   - `scanHash` aday sırası değişse de aynı, aday kümesi değişince farklı.
2. **Migration 0179 + şema** — idempotent SQL, RLS tenant_isolation (0178 deseni), journal idx 179.
3. **DB modülü** — `compat-ai.ts`, index.ts export; `listCompatGroups` source filtresi. db tsc baseline 5.
4. **Kuyruk + iş** — `aiQueue.ts`, `aiRun.ts` (map: tek/çok çağrı; scan: harita → cihazlar → hash → aday yoksa atla →
   AI → `saveAiCompatGroup` + `saveAiScan`; `AiFreeExhaustedError`/3 ardışık hata → dur; kota hatası → dur).
5. **Worker** — kayıt + gece (İstanbul saati, Redis tarih anahtarı, limit 500).
6. **Sunucu eylemleri** — genel bakış, harita çıkar, satır kaydet/sil/toplu onay, tahmin, tara, ayar, ilerleme.
7. **UI** — AiPanel + CompatibilityView değişiklikleri.
8. **Doğrulama** — vitest (ai.test + engine/push), web tsc 25, db tsc 5, CLAUDE.md, commit.
