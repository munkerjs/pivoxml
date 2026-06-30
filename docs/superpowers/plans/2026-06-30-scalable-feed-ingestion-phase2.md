# Ölçeklenebilir Feed İçe Alma — Faz 2 (Worker + Kuyruk + Poll'lü İlerleme) Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ağır feed çalıştırmasını web sürecinden alıp BullMQ kuyruğu + ayrı worker sürecine taşımak; eşzamanlı çoklu kiracıyı adil sınırlarla işlemek; ilerlemeyi uzun HTTP stream yerine `feed_runs` satırından poll ile göstermek.

**Architecture:** runEngine ilerlemeyi `feed_runs` satırına yazar (alias'sız → worker'dan çağrılabilir). Web manuel tetikte BullMQ kuyruğuna iş atar; `apps/web/worker` süreci işi tüketir (global concurrency + kiracı-başı eşzamanlılık + feed başına Redis kilidi). Popup en son run satırını poll eder. Zamanlı görevler de aynı kuyruğa iş atar.

**Tech Stack:** BullMQ + ioredis (Redis :6380), tsx worker süreci, Drizzle (feed_runs progress kolonları), cron-parser (zamanlama).

---

### Task 1: runEngine alias'sız + ilerlemeyi feed_runs'a yaz (poll altyapısı)

**Files:**
- Modify: `packages/db/src/schema/feeds.ts` (feed_runs: processed_count, total_bytes, last_ref)
- Modify: `packages/db/src/feeds-runs.ts` (updateFeedRunProgress, getLatestFeedRun, FeedRunRow alanları)
- Modify: `packages/db/src/index.ts`
- Modify: `apps/web/src/lib/feeds/runEngine.ts` (relative import + flush'ta progress yaz)
- Migration: generate + migrate
- Test: `packages/db/test/feeds-runs.test.ts` (progress alanları)

- [ ] **Step 1: Şema** — `packages/db/src/schema/feeds.ts` `feedRuns` tablosuna `errorMessage` satırından önce ekle (üstte `bigint` import et: `import { ... , bigint } from "drizzle-orm/pg-core";`):

```ts
  processedCount: integer("processed_count").notNull().default(0),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull().default(0),
  lastRef: text("last_ref"),
```

- [ ] **Step 2: feeds-runs.ts** — `FeedRunRow` arabirimine alan ekle:

```ts
  errorMessage: string | null; processedCount: number; totalBytes: number; lastRef: string | null;
}
```
ve iki fonksiyon ekle:

```ts
export async function updateFeedRunProgress(tenantId: string, runId: string, p: { processedCount: number; totalBytes: number; lastRef: string }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ processedCount: p.processedCount, totalBytes: p.totalBytes, lastRef: p.lastRef }).where(eq(schema.feedRuns.id, runId));
  });
}

export async function getLatestFeedRun(tenantId: string, feedId: string): Promise<FeedRunRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns).where(eq(schema.feedRuns.feedId, feedId)).orderBy(desc(schema.feedRuns.startedAt)).limit(1);
    return (rows[0] as FeedRunRow) ?? null;
  });
}
```

- [ ] **Step 3: index.ts export** — feeds-runs export satırına ekle: `updateFeedRunProgress, getLatestFeedRun`.

- [ ] **Step 4: Migration**

```bash
pnpm --filter @velocity/db generate
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate
```
Expected: feed_runs'a 3 kolon ekleyen migration uygulanır.

- [ ] **Step 5: runEngine** — `apps/web/src/lib/feeds/runEngine.ts`: iki import'u relative yap (worker tsx için alias'sız):

```ts
import { flatten } from "./xml";
import { streamProducts } from "./xmlStream";
```
`updateFeedRunProgress`'i db import'una ekle. `flush` içinde progress yaz:

```ts
    const flush = async () => {
      if (buffer.length === 0) return;
      const r = await bulkUpsertFeedProducts(tid, buffer);
      inserted += r.inserted; updated += r.updated; skipped += r.skipped;
      buffer = [];
      await updateFeedRunProgress(tid, runId, { processedCount: processed, totalBytes, lastRef });
      const bytesPct = totalBytes > 0 ? Math.min(99, Math.round((bytesRead / totalBytes) * 100)) : null;
      progressQueue.push({ type: "progress", processed, bytesPct, currentRef: lastRef });
    };
```

- [ ] **Step 6: Test** — `packages/db/test/feeds-runs.test.ts`'e ekle:

```ts
test("progress yaz + getLatestFeedRun", async () => {
  const { createFeedRun, updateFeedRunProgress, getLatestFeedRun } = await import("../src/feeds-runs");
  const runId = await createFeedRun(tenantId, feedId, "manual");
  await updateFeedRunProgress(tenantId, runId, { processedCount: 42, totalBytes: 1000, lastRef: "SKU42" });
  const latest = await getLatestFeedRun(tenantId, feedId);
  expect(latest?.processedCount).toBe(42);
  expect(latest?.lastRef).toBe("SKU42");
});
```

- [ ] **Step 7: Test + commit**

```bash
pnpm --filter @velocity/db exec vitest run test/feeds-runs.test.ts
git add -A && git commit -m "feat(feeds): run ilerlemesi feed_runs'a yazılır (poll altyapısı) + runEngine alias'sız"
```

---

### Task 2: BullMQ kuyruk modülü (enqueue + bağlantı)

**Files:**
- Modify: `apps/web/package.json` (bullmq, ioredis)
- Create: `apps/web/src/lib/feeds/queue.ts`

- [ ] **Step 1: Bağımlılıklar**

Run: `pnpm --filter @velocity/web add bullmq ioredis`
Expected: eklenir. (pnpm takılırsa store lock'u bekle.)

- [ ] **Step 2: Kuyruk modülü** — Create `apps/web/src/lib/feeds/queue.ts`:

```ts
import { Queue } from "bullmq";
import IORedis from "ioredis";

export interface FeedRunJob { tenantId: string; feedId: string; trigger: "manual" | "scheduled" }

const url = process.env.REDIS_URL ?? "redis://localhost:6380";
// BullMQ için maxRetriesPerRequest: null zorunlu.
export const connection = new IORedis(url, { maxRetriesPerRequest: null });
export const FEED_QUEUE = "feed-runs";
export const feedQueue = new Queue<FeedRunJob>(FEED_QUEUE, { connection });

/** Aynı feed kuyrukta beklerken tekrar eklenmesin diye jobId = feed:<id>. */
export async function enqueueFeedRun(job: FeedRunJob): Promise<void> {
  await feedQueue.add("run", job, {
    jobId: `feed:${job.feedId}`,
    removeOnComplete: 200, removeOnFail: 100,
    attempts: 1,
  });
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/lib/feeds/queue.ts
git commit -m "feat(feeds): BullMQ feed-runs kuyruğu + enqueue (ioredis @ Redis:6380)"
```

---

### Task 3: Worker süreci (concurrency + kiracı-başı sınır + feed kilidi)

**Files:**
- Create: `apps/web/worker/index.ts`
- Modify: `apps/web/package.json` (script: `"worker": "tsx worker/index.ts"`)

- [ ] **Step 1: Worker** — Create `apps/web/worker/index.ts`:

```ts
import { Worker } from "bullmq";
import { connection, FEED_QUEUE, type FeedRunJob } from "../src/lib/feeds/queue";
import { runFeedPipeline } from "../src/lib/feeds/runEngine";

const GLOBAL_CONCURRENCY = Number(process.env.FEED_WORKER_CONCURRENCY ?? 4);
const PER_TENANT_LIMIT = Number(process.env.FEED_WORKER_PER_TENANT ?? 1);
const LOCK_TTL_MS = 1000 * 60 * 30; // 30 dk feed kilidi

const inFlightByTenant = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquireTenantSlot(tenantId: string): Promise<void> {
  for (;;) {
    const n = inFlightByTenant.get(tenantId) ?? 0;
    if (n < PER_TENANT_LIMIT) { inFlightByTenant.set(tenantId, n + 1); return; }
    await sleep(250);
  }
}
function releaseTenantSlot(tenantId: string): void {
  const n = (inFlightByTenant.get(tenantId) ?? 1) - 1;
  if (n <= 0) inFlightByTenant.delete(tenantId); else inFlightByTenant.set(tenantId, n);
}

async function withFeedLock<T>(feedId: string, fn: () => Promise<T>): Promise<T | null> {
  const key = `lock:feed:${feedId}`;
  const ok = await connection.set(key, "1", "PX", LOCK_TTL_MS, "NX");
  if (ok !== "OK") return null; // başka worker bu feed'i işliyor
  try { return await fn(); } finally { await connection.del(key); }
}

const worker = new Worker<FeedRunJob>(
  FEED_QUEUE,
  async (job) => {
    const { tenantId, feedId, trigger } = job.data;
    await acquireTenantSlot(tenantId);
    try {
      const ran = await withFeedLock(feedId, async () => {
        for await (const ev of runFeedPipeline(tenantId, feedId, trigger)) {
          if (ev.type === "error") throw new Error(ev.message);
        }
        return true;
      });
      if (ran === null) { await sleep(2000); throw new Error("feed kilitli (eşzamanlı çalıştırma) — yeniden denenecek"); }
    } finally {
      releaseTenantSlot(tenantId);
    }
  },
  { connection, concurrency: GLOBAL_CONCURRENCY },
);

worker.on("failed", (job, err) => console.error(`[feed-worker] ${job?.data?.feedId} başarısız:`, err.message));
worker.on("completed", (job) => console.log(`[feed-worker] ${job.data.feedId} tamam`));
console.log(`[feed-worker] dinliyor (concurrency=${GLOBAL_CONCURRENCY}, perTenant=${PER_TENANT_LIMIT})`);
```

- [ ] **Step 2: package.json script** — `apps/web/package.json` scripts'e ekle:

```json
    "worker": "tsx worker/index.ts",
```

- [ ] **Step 3: Duman testi (Redis + worker)**

Run (compose Redis ayakta olmalı): `pnpm --filter @velocity/web exec tsx -e "import('./src/lib/feeds/queue').then(async m => { await m.enqueueFeedRun({tenantId:'00000000-0000-0000-0000-000000000000',feedId:'00000000-0000-0000-0000-000000000000',trigger:'manual'}); console.log('enqueued'); process.exit(0); })"`
Expected: "enqueued" (kuyruğa eklenir; geçersiz id worker'da feed bulunamadı ile loglanır — bağlantı doğrulanmış olur).

- [ ] **Step 4: Commit**

```bash
git add apps/web/worker/index.ts apps/web/package.json
git commit -m "feat(feeds): worker süreci — global concurrency + kiracı-başı sınır + feed kilidi"
```

---

### Task 4: Web manuel tetik → enqueue + poll (stream route kaldır)

**Files:**
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/operations/actions.ts` (enqueueRun, getRunStatus)
- Modify: `apps/web/src/app/(with-layout)/feeds/[id]/operations/ManualTrigger.tsx`
- Delete: `apps/web/src/app/(with-layout)/feeds/[id]/run/route.ts`
- Modify: `apps/web/src/app/(with-layout)/feeds/[id]/runActions.ts` (runFeedNow → enqueue)

- [ ] **Step 1: actions** — Create `operations/actions.ts`:

```ts
"use server";
import { tenantHasModule, getLatestFeedRun, type FeedRunRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueFeedRun } from "@/lib/feeds/queue";

export async function enqueueRun(feedId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!(await tenantHasModule(tid, "manual_trigger"))) return { ok: false, error: "Paketinizde bu özellik yok." };
  await enqueueFeedRun({ tenantId: tid, feedId, trigger: "manual" });
  return { ok: true };
}

export interface RunStatus { status: string; processed: number; totalBytes: number; lastRef: string | null; inserted: number; updated: number; skipped: number; errorMessage: string | null; startedAt: string | null }
export async function getRunStatus(feedId: string): Promise<RunStatus | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const r: FeedRunRow | null = await getLatestFeedRun(tid, feedId);
  if (!r) return null;
  return { status: r.status, processed: r.processedCount, totalBytes: r.totalBytes, lastRef: r.lastRef,
    inserted: r.insertedCount, updated: r.updatedCount, skipped: r.skippedCount, errorMessage: r.errorMessage,
    startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : null };
}
```

- [ ] **Step 2: ManualTrigger** — enqueue + 1.5sn poll ile değiştir. `ManualTrigger.tsx` içeriğini şununla değiştir:

```tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { enqueueRun, getRunStatus } from "./actions";

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [st, setSt] = useState<Awaited<ReturnType<typeof getRunStatus>>>(null);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } setRunning(false); };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    setOpen(true); setRunning(true); setErr(null); setSt(null);
    const res = await enqueueRun(feedId);
    if (!res.ok) { setErr(res.error ?? "Hata"); setRunning(false); return; }
    timer.current = setInterval(async () => {
      const s = await getRunStatus(feedId);
      setSt(s);
      if (s && (s.status === "success" || s.status === "error")) { if (s.status === "error") setErr(s.errorMessage ?? "Hata"); stop(); }
    }, 1500);
  };

  const done = st?.status === "success";
  return (
    <>
      <Button disabled={locked} onClick={start}><Play className="size-4" /> Manuel Tetikle</Button>
      {locked && <p className="mt-2 text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}
      <Modal open={open} onClose={() => { if (!running) setOpen(false); }} title="XML Okunuyor">
        <div className="space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div className="h-full w-1/3 animate-pulse bg-primary" style={done ? { width: "100%" } : undefined} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">İşlenen: {st?.processed ?? 0}</span>
            <span className="font-medium">{st?.status === "running" ? "okunuyor…" : st?.status ?? (running ? "kuyrukta…" : "")}</span>
          </div>
          {st?.lastRef && <p className="truncate text-sm">Okunan: <span className="font-mono">{st.lastRef}</span></p>}
          {err && <p className="text-sm text-destructive">{err}</p>}
          {done && (
            <div className="rounded-md border p-3 text-sm">
              <p className="mb-1 font-medium">Tamamlandı</p>
              <ul className="space-y-0.5 text-muted-foreground">
                <li>İşlenen: {st.processed}</li><li>Eklenen: {st.inserted}</li>
                <li>Güncellenen: {st.updated}</li><li>Atlanan: {st.skipped}</li>
              </ul>
              <Link href={`/feeds/${feedId}/logs`} className="mt-2 inline-block text-primary hover:underline">Logları gör →</Link>
            </div>
          )}
          <div className="flex justify-end"><Button variant="outline" disabled={running} onClick={() => setOpen(false)}>Kapat</Button></div>
        </div>
      </Modal>
    </>
  );
}
```

- [ ] **Step 3: stream route'u kaldır + runFeedNow enqueue**

```bash
git rm "apps/web/src/app/(with-layout)/feeds/[id]/run/route.ts"
```
`runActions.ts` içeriğini şununla değiştir (zamanlı/uyumluluk için enqueue eden ince action):

```ts
"use server";
import { currentTenantId } from "@/lib/tenant";
import { enqueueFeedRun } from "@/lib/feeds/queue";

export interface RunResult { ok: boolean; error?: string }
export async function runFeedNow(feedId: string): Promise<RunResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  await enqueueFeedRun({ tenantId: tid, feedId, trigger: "manual" });
  return { ok: true };
}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @velocity/web build
git add -A && git commit -m "feat(feeds): manuel tetik kuyruğa atar + popup feed_runs'ı poll eder (uzun stream kalktı)"
```

---

### Task 5: Zamanlı tetikleyici (cron-parser ile due feed'leri enqueue)

**Files:**
- Modify: `apps/web/package.json` (cron-parser)
- Modify: `apps/web/worker/index.ts` (repeatable scheduler job)
- Modify: `packages/db/src/feeds.ts` (listDueScheduledFeeds)
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: cron-parser**

Run: `pnpm --filter @velocity/web add cron-parser`

- [ ] **Step 2: due feed sorgusu** — `packages/db/src/feeds.ts`'e ekle (global, tenant-bağımsız; admin/worker bağlamı):

```ts
export interface DueFeed { id: string; tenantId: string; cronExpr: string | null; lastRunAt: Date | null }
export async function listScheduledFeeds(): Promise<DueFeed[]> {
  const db = getDb();
  const rows = await db.select({ id: schema.supplierFeeds.id, tenantId: schema.supplierFeeds.tenantId, cronExpr: schema.supplierFeeds.cronExpr, lastRunAt: schema.supplierFeeds.lastRunAt })
    .from(schema.supplierFeeds)
    .where(and(eq(schema.supplierFeeds.scheduleStatus, true), eq(schema.supplierFeeds.status, true)));
  return rows as DueFeed[];
}
```
(Üstte `getDb` ve `and, eq` import edildiğinden emin ol.) Export'a `listScheduledFeeds` + `DueFeed` ekle.

- [ ] **Step 3: Scheduler** — `apps/web/worker/index.ts` sonuna ekle:

```ts
import parser from "cron-parser";
import { listScheduledFeeds } from "@velocity/db";
import { enqueueFeedRun } from "../src/lib/feeds/queue";

// Her dakika: zamanı gelen aktif-zamanlı feed'leri kuyruğa at.
const PRESET_CRON: Record<string, string> = {
  every_15m: "*/15 * * * *", hourly: "0 * * * *", every_6h: "0 */6 * * *", daily: "0 3 * * *",
};
setInterval(async () => {
  try {
    const feeds = await listScheduledFeeds();
    const now = new Date();
    for (const f of feeds) {
      if (!f.cronExpr) continue;
      const expr = PRESET_CRON[f.cronExpr] ?? f.cronExpr;
      let due = false;
      try { const it = parser.parseExpression(expr, { currentDate: f.lastRunAt ?? new Date(now.getTime() - 86400000) }); due = it.next().toDate() <= now; } catch { due = false; }
      if (due) await enqueueFeedRun({ tenantId: f.tenantId, feedId: f.id, trigger: "scheduled" });
    }
  } catch (e) { console.error("[feed-scheduler]", (e as Error).message); }
}, 60_000);
```
(`PRESET_CRON` anahtarlarını `catalog`'daki cronPresets ile hizala; runEngine zaten `updateFeed(...)` ile `lastRunAt`'i günceller → tekrar enqueue önlenir. lastRunAt güncellemesini doğrula; yoksa runEngine `finishFeedRun` yanında `updateFeed(tid, feedId, { lastRunAt: new Date() })` ekle.)

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat(feeds): worker zamanlayıcı — due feed'leri (cron) kuyruğa atar"
```

---

### Task 6: Dev runbook + uçtan uca doğrulama

- [ ] **Step 1: README/not** — `docs/` veya kök README'ye worker çalıştırma notu: `pnpm --filter @velocity/web worker` (Redis ayakta olmalı). Prod: ayrı konteyner aynı komut.
- [ ] **Step 2: Tüm db testleri** — `pnpm --filter @velocity/db exec vitest run` → yeşil.
- [ ] **Step 3: Build** — `pnpm --filter @velocity/web build` → yeşil.
- [ ] **Step 4: Manuel duman** — worker'ı başlat; bir feed'de Manuel Tetikle → kuyruk → worker işler → popup poll ile ilerleme + özet; Loglar kaydı. İki kiracıyı aynı anda tetikle → her ikisi de ilerler, biri diğerini bloklamaz (perTenant=1 ile sıralı; concurrency ile paralel kiracılar).
- [ ] **Step 5: Commit (gerekiyorsa)** — `git commit -am "chore(feeds): faz 2 worker doğrulama"`

---

## Self-Review Notları
- **Spec FAZ 2 kapsamı:** worker+kuyruk→Task 2/3; concurrency+kiracı-başı+kilit→Task 3; zamanlı→Task 5. **FAZ 3** (poll ilerleme)→Task 1+4. Birleştirildi çünkü iş worker'a taşınınca stream popup'ı çalışmaz; poll zorunlu.
- **Tip tutarlılığı:** `FeedRunJob{tenantId,feedId,trigger}` Task 2↔3↔4↔5 aynı. `getLatestFeedRun`/`updateFeedRunProgress` Task 1↔4 aynı. `RunStatus` Task 4 içi tutarlı.
- **App her commit'te çalışır:** Task 1–3 davranışı değiştirmez (web hâlâ inline stream route ile çalışır); Task 4 enqueue'ye geçer (worker gerekli).
- **Riskler:** bullmq/ioredis/cron-parser kurulumu (pnpm); worker ayrı süreç (prod'da konteyner); `lastRunAt` güncellemesi scheduler tekrarını önler (runEngine'de doğrula).
```
