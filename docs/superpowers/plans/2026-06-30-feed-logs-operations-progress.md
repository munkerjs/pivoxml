# Feed Loglama + İşlemler (Manuel Tetikle) + Canlı İlerleme — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Her XML çalıştırma döngüsünü loglayan (özet + sorunlular, 14 gün saklama) bir **Loglar** sekmesi ve paket-kilitli **İşlemler** sekmesinde canlı ilerleme popup'ı (o an okunan ürün + 0–100) ile manuel tetikleme eklemek.

**Architecture:** Pipeline saf karar mantığı `evaluateProduct` olarak `@velocity/db`'ye taşınır (test edilebilir). App'te bir async generator (`runFeedPipeline`) bunu + DB run/log yazımını orkestre eder ve ilerleme olayları `yield` eder. Manuel tetikleme bir **Route Handler** ile NDJSON stream eder (server action stream edemez); popup `fetch` ile okur. Loglama iki tabloda: `feed_runs` (özet) + `feed_run_events` (yalnızca sorunlular), 14 gün retention çalıştırma başında purge.

**Tech Stack:** Next 16 (app router, route handlers, ReadableStream), Drizzle + Postgres (RLS, `withTenant`), Vitest + Testcontainers, React client components, SimpleGrid/Modal/DataGrid mevcut bileşenleri.

---

### Task 1: `evaluateProduct` saf karar fonksiyonu (DB)

Pipeline'ın ürün-başı kararını (map → kural → finans → matchValue) saf, test edilebilir bir fonksiyona çıkarır. Hem generator hem mevcut `runFeedNow` bunu kullanır (DRY).

**Files:**
- Modify: `packages/db/src/feeds-pipeline.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/feeds-pipeline.test.ts`

- [ ] **Step 1: Failing test ekle** — `packages/db/test/feeds-pipeline.test.ts` sonuna:

```ts
import { evaluateProduct } from "../src/feeds-pipeline";
import type { MappingRow } from "../src/feeds-mappings";
import type { RuleWithConditions } from "../src/feeds-rules";

test("evaluateProduct ready/skip sonuçları", () => {
  const f = [
    { path: "P.Sku", value: "SKU9" },
    { path: "P.Name", value: "Kupa" },
    { path: "P.Price", value: "100" },
  ];
  const ms = [
    map({ targetField: "matchValue", sourcePath: "P.Sku" }),
    map({ targetField: "name", sourcePath: "P.Name" }),
    map({ targetField: "price", sourcePath: "P.Price" }),
  ];
  const opts = { feedId: "f", supplierId: "s", fallbackCurrency: "TRY", rate: 0 };
  const ok = evaluateProduct(f, ms, [], opts);
  expect(ok.kind).toBe("ready");
  if (ok.kind === "ready") { expect(ok.input.matchValue).toBe("SKU9"); expect(ok.input.name).toBe("Kupa"); }

  // matchValue eşlemesi yoksa → skipped_no_value
  const noMv = evaluateProduct(f, [map({ targetField: "name", sourcePath: "P.Name" })], [], opts);
  expect(noMv.kind).toBe("skip");
  if (noMv.kind === "skip") expect(noMv.reason).toBe("skipped_no_value");
});
```

> Not: `map(...)` yardımcı fonksiyonu test dosyasında zaten tanımlı.

- [ ] **Step 2: Test çalıştır, FAIL gör**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-pipeline.test.ts`
Expected: FAIL — `evaluateProduct is not a function`.

- [ ] **Step 3: `evaluateProduct` implement et** — `packages/db/src/feeds-pipeline.ts` içine, `dataHash`'ten sonra ekle (üstte import: `import type { FeedProductInput } from "./feeds-products";`):

```ts
export type SkipReason = "mapping_failed" | "skipped_rule" | "skipped_no_value";
export type EvalOutcome =
  | { kind: "ready"; input: FeedProductInput }
  | { kind: "skip"; reason: SkipReason; ref: string };

const sOrNull = (v?: string) => (v != null && v !== "" ? v : null);
const iOrNull = (v?: string) => (v != null && v !== "" ? Math.trunc(parseFloat(v.replace(",", ".")) || 0) : null);

/** Tek ürünü değerlendirir: upsert'e hazır input veya atlama nedeni döner (saf, IO yok). */
export function evaluateProduct(
  fields: PField[],
  mappings: MappingRow[],
  rules: RuleWithConditions[],
  opts: { feedId: string; supplierId: string | null; fallbackCurrency: string; rate: number },
): EvalOutcome {
  const mapped = mapProduct(fields, mappings);
  if (!mapped) return { kind: "skip", reason: "mapping_failed", ref: "" };
  const ruled = applyRules(fields, mapped.product, rules);
  const ref = (mapped.product.matchValue ?? mapped.product.name ?? "").trim();
  if (ruled.skipped) return { kind: "skip", reason: "skipped_rule", ref };
  const fin = applyFinance(ruled.product, opts.fallbackCurrency, opts.rate);
  const matchValue = (fin.matchValue ?? "").trim();
  if (!matchValue) return { kind: "skip", reason: "skipped_no_value", ref };
  const input: FeedProductInput = {
    feedId: opts.feedId, supplierId: opts.supplierId, matchValue,
    name: sOrNull(fin.name), sku: sOrNull(fin.sku), mpn: sOrNull(fin.mpn), brand: sOrNull(fin.brand),
    description: sOrNull(fin.description), shortDescription: sOrNull(fin.shortDescription),
    price: sOrNull(fin.price), priceConverted: sOrNull(fin.priceConverted), currency: sOrNull(fin.currency),
    vat: sOrNull(fin.vat), stock: iOrNull(fin.stock), minOrder: iOrNull(fin.minOrder), maxOrder: iOrNull(fin.maxOrder),
    stockUnit: sOrNull(fin.stockUnit), en: sOrNull(fin.en), boy: sOrNull(fin.boy), yukseklik: sOrNull(fin.yukseklik),
    genislik: sOrNull(fin.genislik), weight: sOrNull(fin.weight), extraShipping: sOrNull(fin.extraShipping),
    images: mapped.images, status: true, dataHash: dataHash(fin, mapped.images),
  };
  return { kind: "ready", input };
}
```

- [ ] **Step 4: `index.ts` export** — `packages/db/src/index.ts` satır 35'i güncelle:

```ts
export { getValues, mapProduct, applyRules, applyFinance, dataHash, evaluateProduct } from "./feeds-pipeline";
export type { PField, EvalOutcome, SkipReason } from "./feeds-pipeline";
```

- [ ] **Step 5: Test PASS**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-pipeline.test.ts`
Expected: PASS (tüm testler).

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/feeds-pipeline.ts packages/db/src/index.ts packages/db/test/feeds-pipeline.test.ts
git commit -m "feat(db): evaluateProduct saf ürün-değerlendirme fonksiyonu"
```

---

### Task 2: Loglama şeması + DB modülü (`feed_runs`, `feed_run_events`)

**Files:**
- Modify: `packages/db/src/schema/feeds.ts`
- Create: `packages/db/src/feeds-runs.ts`
- Modify: `packages/db/src/index.ts`
- Modify: `packages/db/migrations/rls/0000_rls.sql`
- Test: `packages/db/test/feeds-runs.test.ts`

- [ ] **Step 1: Şema tabloları** — `packages/db/src/schema/feeds.ts` sonuna ekle (dosyada `pgTable, uuid, text, integer, timestamp, index` zaten import):

```ts
export const feedRuns = pgTable("feed_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("manual"),
  status: text("status").notNull().default("running"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  readCount: integer("read_count").notNull().default(0),
  insertedCount: integer("inserted_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  errorMessage: text("error_message"),
}, (t) => ({ feedIdx: index("feed_runs_feed_idx").on(t.feedId) }));

export const feedRunEvents = pgTable("feed_run_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => feedRuns.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  level: text("level").notNull().default("warn"),
  type: text("type").notNull(),
  productRef: text("product_ref"),
  message: text("message").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ runIdx: index("feed_run_events_run_idx").on(t.runId) }));
```

- [ ] **Step 2: DB modülü** — Create `packages/db/src/feeds-runs.ts`:

```ts
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type RunTrigger = "manual" | "scheduled";
export type RunStatus = "running" | "success" | "error";
export type RunEventType =
  | "skipped_no_match" | "skipped_rule" | "skipped_no_value"
  | "mapping_failed" | "http_error" | "parse_error" | "error";

export interface FeedRunRow {
  id: string; tenantId: string; feedId: string; trigger: RunTrigger; status: RunStatus;
  startedAt: Date; finishedAt: Date | null; readCount: number; insertedCount: number;
  updatedCount: number; skippedCount: number; errorCount: number; errorMessage: string | null;
}
export interface FeedRunEventRow {
  id: string; tenantId: string; runId: string; feedId: string; level: "warn" | "error";
  type: RunEventType; productRef: string | null; message: string; createdAt: Date;
}
export interface FinishRunPatch {
  status: RunStatus; readCount: number; insertedCount: number; updatedCount: number;
  skippedCount: number; errorCount: number; errorMessage?: string | null;
}

export async function createFeedRun(tenantId: string, feedId: string, trigger: RunTrigger): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.feedRuns).values({ tenantId, feedId, trigger }).returning({ id: schema.feedRuns.id });
    return row.id;
  });
}

export async function finishFeedRun(tenantId: string, runId: string, patch: FinishRunPatch): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ ...patch, finishedAt: new Date() }).where(eq(schema.feedRuns.id, runId));
  });
}

export async function addFeedRunEvent(tenantId: string, e: {
  runId: string; feedId: string; level: "warn" | "error"; type: RunEventType; productRef?: string | null; message?: string;
}): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.feedRunEvents).values({
      tenantId, runId: e.runId, feedId: e.feedId, level: e.level, type: e.type,
      productRef: e.productRef ?? null, message: e.message ?? "",
    });
  });
}

export async function listFeedRuns(tenantId: string, feedId: string, days = 14): Promise<FeedRunRow[]> {
  const since = new Date(Date.now() - days * 86400000);
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), gte(schema.feedRuns.startedAt, since)))
      .orderBy(desc(schema.feedRuns.startedAt));
    return rows as FeedRunRow[];
  });
}

export async function listFeedRunEvents(tenantId: string, runId: string): Promise<FeedRunEventRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRunEvents)
      .where(eq(schema.feedRunEvents.runId, runId))
      .orderBy(asc(schema.feedRunEvents.createdAt));
    return rows as FeedRunEventRow[];
  });
}

export async function purgeFeedRunsOlderThan(tenantId: string, days = 14): Promise<void> {
  const cutoff = new Date(Date.now() - days * 86400000);
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedRuns).where(lt(schema.feedRuns.startedAt, cutoff)); // events cascade
  });
}
```

- [ ] **Step 3: index.ts export** — `packages/db/src/index.ts` Task 1'deki feeds-pipeline satırlarının altına ekle:

```ts
export {
  createFeedRun, finishFeedRun, addFeedRunEvent, listFeedRuns, listFeedRunEvents, purgeFeedRunsOlderThan,
} from "./feeds-runs";
export type { FeedRunRow, FeedRunEventRow, RunTrigger, RunStatus, RunEventType, FinishRunPatch } from "./feeds-runs";
```

- [ ] **Step 4: RLS** — `packages/db/migrations/rls/0000_rls.sql` FOREACH dizisinin sonuna `,'feed_runs','feed_run_events'` ekle:

```sql
  FOREACH t IN ARRAY ARRAY['memberships','invitations','audit_logs','job_runs','consents','suppliers','supplier_feeds','feed_field_mappings','feed_filter_rules','feed_filter_conditions','feed_products','feed_runs','feed_run_events']
```

> Not: RLS dosyası idempotent (DROP/CREATE POLICY) — yeni migration ile yeniden çalıştırılacak. Eğer 0000 tek seferlik ise, aynı FOREACH bloğunu içeren yeni bir `migrations/rls/0001_rls_feed_runs.sql` oluştur (sadece iki yeni tabloyu içeren ARRAY ile). Mevcut RLS desenini takip et.

- [ ] **Step 5: Migration üret + uygula**

```bash
pnpm --filter @velocity/db generate
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate
```
Expected: yeni `00XX_*.sql` (feed_runs + feed_run_events) üretilir ve uygulanır; "migrations applied".

- [ ] **Step 6: Failing test** — Create `packages/db/test/feeds-runs.test.ts`:

```ts
import { expect, test } from "vitest";
import { withTestTenant } from "./helpers"; // mevcut harness deseni; yoksa feeds-mappings.test.ts'teki kurulumu kopyala
import {
  createFeedRun, finishFeedRun, addFeedRunEvent, listFeedRuns, listFeedRunEvents, purgeFeedRunsOlderThan,
} from "../src/feeds-runs";

test("feed run + event yaşam döngüsü ve 14 gün purge", async () => {
  await withTestTenant(async ({ tenantId, feedId }) => {
    const runId = await createFeedRun(tenantId, feedId, "manual");
    await addFeedRunEvent(tenantId, { runId, feedId, level: "warn", type: "skipped_rule", productRef: "SKU1", message: "kural" });
    await finishFeedRun(tenantId, runId, { status: "success", readCount: 3, insertedCount: 1, updatedCount: 1, skippedCount: 1, errorCount: 0 });

    const runs = await listFeedRuns(tenantId, feedId);
    expect(runs.length).toBe(1);
    expect(runs[0].status).toBe("success");
    expect(runs[0].readCount).toBe(3);

    const events = await listFeedRunEvents(tenantId, runId);
    expect(events.length).toBe(1);
    expect(events[0].type).toBe("skipped_rule");

    // purge 0 gün → her şey silinir (cascade event'ler de)
    await purgeFeedRunsOlderThan(tenantId, 0);
    expect((await listFeedRuns(tenantId, feedId)).length).toBe(0);
    expect((await listFeedRunEvents(tenantId, runId)).length).toBe(0);
  });
});
```

> `withTestTenant` yardımcı `feeds-mappings.test.ts`'te kullanılan tenant+feed kurulum desenini izlemeli (yoksa o dosyadaki kurulumu birebir uyarlayarak bir `tenantId` + `feedId` üret). İlgili harness'ı `feeds-mappings.test.ts`'ten kopyala.

- [ ] **Step 7: Test çalıştır**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-runs.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/db/src/schema/feeds.ts packages/db/src/feeds-runs.ts packages/db/src/index.ts packages/db/migrations packages/db/test/feeds-runs.test.ts
git commit -m "feat(db): feed_runs + feed_run_events şeması, modül, RLS, 14g purge"
```

---

### Task 3: Paket özelliği `manual_trigger` + `tenantHasModule`

**Files:**
- Modify: `packages/db/src/catalog.ts`
- Modify: `packages/db/src/subscriptions.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Katalog** — `packages/db/src/catalog.ts` `MODULES` dizisine ekle:

```ts
  { key: "channels", label: "Kanallar" },
  { key: "manual_trigger", label: "Manuel Tetikle" },
] as const;
```

- [ ] **Step 2: `tenantHasModule`** — `packages/db/src/subscriptions.ts` sonuna ekle (üstte `import { getPackage } from "./packages";` ve `import type { ModuleKey } from "./catalog";`):

```ts
export async function tenantHasModule(tenantId: string, moduleKey: ModuleKey, db: Database = getDb()): Promise<boolean> {
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return false;
  const pkg = await getPackage(sub.packageId, db);
  return !!pkg?.modules.includes(moduleKey);
}
```

- [ ] **Step 3: Export** — `packages/db/src/index.ts` satır 52'yi güncelle:

```ts
export { createPendingSubscription, activateSubscription, getActiveSubscription, getLatestSubscription, tenantHasModule } from "./subscriptions";
```

- [ ] **Step 4: Tip kontrolü** — Build ile doğrula (Task 6'da topluca). Şimdilik:

Run: `pnpm --filter @velocity/db exec tsc --noEmit`
Expected: hata yok.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/catalog.ts packages/db/src/subscriptions.ts packages/db/src/index.ts
git commit -m "feat(db): manual_trigger paket özelliği + tenantHasModule"
```

---

### Task 4: Çalıştırma motoru (generator) + `runFeedNow` refactor

**Files:**
- Create: `apps/web/src/lib/feeds/runEngine.ts`
- Modify: `apps/web/src/app/(with-layout)/feeds/[id]/runActions.ts`

- [ ] **Step 1: Generator** — Create `apps/web/src/lib/feeds/runEngine.ts`:

```ts
import {
  getFeed, getFeedAuthPassword, updateFeed, listMappings, getRulesWithConditions, getTryRate,
  upsertFeedProduct, evaluateProduct, createFeedRun, finishFeedRun, addFeedRunEvent, purgeFeedRunsOlderThan,
  type PField, type RunTrigger, type RunEventType,
} from "@velocity/db";
import { parseProducts } from "@/lib/feeds/xml";

export interface RunSummary { total: number; inserted: number; updated: number; skipped: number }
export type RunProgress =
  | { type: "progress"; index: number; total: number; currentRef: string }
  | { type: "done"; summary: RunSummary }
  | { type: "error"; message: string };

const SKIP_MSG: Record<string, string> = {
  mapping_failed: "Eşleştirme uygulanamadı (zorunlu alan boş).",
  skipped_rule: "Filtre kuralı ürünü atladı.",
  skipped_no_value: "Eşleştirme değeri (matchValue) boş.",
};

export async function* runFeedPipeline(tid: string, feedId: string, trigger: RunTrigger = "manual"): AsyncGenerator<RunProgress> {
  await purgeFeedRunsOlderThan(tid, 14);
  const feed = await getFeed(tid, feedId);
  if (!feed) { yield { type: "error", message: "Feed bulunamadı." }; return; }
  if (!feed.xmlUrl) { yield { type: "error", message: "XML URL tanımlı değil." }; return; }

  const runId = await createFeedRun(tid, feedId, trigger);
  const fail = async (etype: RunEventType, message: string) => {
    await addFeedRunEvent(tid, { runId, feedId, level: "error", type: etype, message });
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: message });
  };

  try {
    const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
    const headers: Record<string, string> = { ...(feed.authHeaders ?? {}) };
    if (feed.userAgent) headers["User-Agent"] = feed.userAgent;
    if (feed.authUsername) headers["Authorization"] = "Basic " + Buffer.from(`${feed.authUsername}:${password ?? ""}`).toString("base64");

    let xml: string;
    try {
      const res = await fetch(feed.xmlUrl, { headers });
      if (!res.ok) { await fail("http_error", `HTTP ${res.status}`); yield { type: "error", message: `HTTP ${res.status}` }; return; }
      xml = await res.text();
    } catch (e) { const m = (e as Error).message; await fail("http_error", m); yield { type: "error", message: m }; return; }

    let products;
    try { products = parseProducts(xml, feed.productNodePath ?? undefined, feed.productBatchSize).products; }
    catch (e) { const m = "XML ayrıştırılamadı: " + (e as Error).message; await fail("parse_error", m); yield { type: "error", message: m }; return; }

    const mappings = await listMappings(tid, feedId);
    const rules = await getRulesWithConditions(tid, feedId);
    let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }

    const total = products.length;
    let inserted = 0, updated = 0, skipped = 0;
    for (let i = 0; i < products.length; i++) {
      const fields = products[i].fields as PField[];
      const out = evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, rate });
      let currentRef = "";
      if (out.kind === "skip") {
        skipped++; currentRef = out.ref;
        await addFeedRunEvent(tid, { runId, feedId, level: "warn", type: out.reason, productRef: out.ref || null, message: SKIP_MSG[out.reason] ?? out.reason });
      } else {
        currentRef = out.input.matchValue;
        const res = await upsertFeedProduct(tid, out.input);
        if (res === "inserted") inserted++; else if (res === "updated") updated++; else skipped++;
      }
      yield { type: "progress", index: i + 1, total, currentRef };
    }

    await updateFeed(tid, feedId, {});
    await finishFeedRun(tid, runId, { status: "success", readCount: total, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 0 });
    yield { type: "done", summary: { total, inserted, updated, skipped } };
  } catch (e) {
    const m = (e as Error).message;
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: m });
    yield { type: "error", message: m };
  }
}
```

- [ ] **Step 2: `runFeedNow` refactor** — `apps/web/src/app/(with-layout)/feeds/[id]/runActions.ts` tamamını şununla değiştir:

```ts
"use server";
import { revalidatePath } from "next/cache";
import { currentTenantId } from "@/lib/tenant";
import { runFeedPipeline } from "@/lib/feeds/runEngine";

export interface RunResult { ok: boolean; inserted?: number; updated?: number; skipped?: number; error?: string }

export async function runFeedNow(feedId: string): Promise<RunResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  let summary: { total: number; inserted: number; updated: number; skipped: number } | undefined;
  for await (const ev of runFeedPipeline(tid, feedId, "manual")) {
    if (ev.type === "error") return { ok: false, error: ev.message };
    if (ev.type === "done") summary = ev.summary;
  }
  revalidatePath(`/feeds/${feedId}/products`);
  return { ok: true, inserted: summary?.inserted, updated: summary?.updated, skipped: summary?.skipped };
}
```

- [ ] **Step 3: Build doğrula** (topluca Task 6'da). İsteğe bağlı erken kontrol:

Run: `pnpm --filter @velocity/web exec tsc --noEmit`
Expected: hata yok.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/feeds/runEngine.ts "apps/web/src/app/(with-layout)/feeds/[id]/runActions.ts"
git commit -m "feat(feeds): çalıştırma motoru generator + runFeedNow refactor (loglu)"
```

---

### Task 5: Streaming Route Handler (manuel tetikleme)

**Files:**
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/run/route.ts`

- [ ] **Step 1: Route handler** — Create dosya:

```ts
import { currentTenantId } from "@/lib/tenant";
import { tenantHasModule } from "@velocity/db";
import { runFeedPipeline } from "@/lib/feeds/runEngine";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid) return new Response("unauthorized", { status: 401 });
  if (!(await tenantHasModule(tid, "manual_trigger"))) return new Response("forbidden", { status: 403 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of runFeedPipeline(tid, id, "manual")) {
          controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
        }
      } catch (e) {
        controller.enqueue(encoder.encode(JSON.stringify({ type: "error", message: (e as Error).message }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" } });
}
```

- [ ] **Step 2: Commit**

```bash
git add "apps/web/src/app/(with-layout)/feeds/[id]/run/route.ts"
git commit -m "feat(feeds): manuel tetikleme için NDJSON stream route handler"
```

---

### Task 6: İşlemler sekmesi + canlı ilerleme popup + FeedTabs + Ürün Havuzu butonunu kaldır

**Files:**
- Modify: `apps/web/src/app/(with-layout)/feeds/FeedTabs.tsx`
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/operations/page.tsx`
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/operations/ManualTrigger.tsx`
- Modify: `apps/web/src/app/(with-layout)/feeds/[id]/products/page.tsx` (RunFeedButton kaldır)

- [ ] **Step 1: FeedTabs** — `FeedTabs.tsx` `tabs` dizisine Ürün Havuzu'ndan sonra ekle:

```ts
    { href: `/feeds/${feedId}/products`, label: "Ürün Havuzu" },
    { href: `/feeds/${feedId}/operations`, label: "İşlemler" },
    { href: `/feeds/${feedId}/logs`, label: "Loglar" },
  ];
```

- [ ] **Step 2: ManualTrigger (client) popup** — Create `operations/ManualTrigger.tsx`:

```tsx
"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";

interface Summary { total: number; inserted: number; updated: number; skipped: number }

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pct = total > 0 ? Math.round((index / total) * 100) : 0;

  const start = async () => {
    setOpen(true); setRunning(true); setSummary(null); setErr(null); setIndex(0); setTotal(0); setCurrent("");
    try {
      const res = await fetch(`/feeds/${feedId}/run`, { method: "POST" });
      if (!res.ok || !res.body) { setErr(res.status === 403 ? "Paketinizde bu özellik yok." : `Hata: ${res.status}`); setRunning(false); return; }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as
            | { type: "progress"; index: number; total: number; currentRef: string }
            | { type: "done"; summary: Summary }
            | { type: "error"; message: string };
          if (ev.type === "progress") { setIndex(ev.index); setTotal(ev.total); setCurrent(ev.currentRef); }
          else if (ev.type === "done") setSummary(ev.summary);
          else if (ev.type === "error") setErr(ev.message);
        }
      }
    } catch (e) { setErr((e as Error).message); }
    finally { setRunning(false); }
  };

  return (
    <>
      <Button disabled={locked} onClick={start}><Play className="size-4" /> Manuel Tetikle</Button>
      {locked && <p className="mt-2 text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}

      <Modal open={open} onClose={() => { if (!running) setOpen(false); }} title="XML Okunuyor">
        <div className="space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{total ? `${index} / ${total}` : (running ? "Başlatılıyor…" : "")}</span>
            <span className="font-medium">%{pct}</span>
          </div>
          {current && <p className="truncate text-sm">Okunan: <span className="font-mono">{current}</span></p>}

          {err && <p className="text-sm text-destructive">{err}</p>}
          {summary && (
            <div className="rounded-md border p-3 text-sm">
              <p className="mb-1 font-medium">Tamamlandı</p>
              <ul className="space-y-0.5 text-muted-foreground">
                <li>Okunan: {summary.total}</li>
                <li>Eklenen: {summary.inserted}</li>
                <li>Güncellenen: {summary.updated}</li>
                <li>Atlanan: {summary.skipped}</li>
              </ul>
              <Link href={`/feeds/${feedId}/logs`} className="mt-2 inline-block text-primary hover:underline">Logları gör →</Link>
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="outline" disabled={running} onClick={() => setOpen(false)}>Kapat</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
```

> Başarı sonrası `toast` opsiyonel; özet popup yeterli. (Import edilen `toast` kullanılmıyorsa import satırını çıkar.)

- [ ] **Step 3: İşlemler page (server, paket-kilidi)** — Create `operations/page.tsx`:

```tsx
import { notFound, redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getFeed, tenantHasModule } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { ManualTrigger } from "./ManualTrigger";

export const dynamic = "force-dynamic";

export default async function FeedOperationsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const canManual = await tenantHasModule(tid, "manual_trigger");

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{!canManual && <Lock className="size-4 text-muted-foreground" />}Manuel Tetikleme</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            XML kaynağını şimdi okuyup ürünleri Ürün Havuzu'na getirir. Zamanlanmış görevlerden bağımsız çalışır.
          </p>
          <ManualTrigger feedId={id} locked={!canManual} />
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Ürün Havuzu butonunu kaldır** — `products/page.tsx`'te `import { RunFeedButton }` satırını ve `<RunFeedButton feedId={id} />` kullanımını sil (yerine boşluk bırak). `RunFeedButton.tsx` dosyası silinebilir (artık kullanılmıyor): `git rm apps/web/src/app/(with-layout)/feeds/[id]/products/RunFeedButton.tsx`.

- [ ] **Step 5: Build**

Run: `pnpm --filter @velocity/web build`
Expected: derleme başarılı; `/feeds/[id]/operations` ve `/feeds/[id]/run` route'ları listelenir.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(feeds): İşlemler sekmesi + canlı ilerleme popup (paket-kilitli); Şimdi Çalıştır taşındı"
```

---

### Task 7: Loglar sekmesi (runs grid + run event detayları)

**Files:**
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/logs/page.tsx`
- Create: `apps/web/src/app/(with-layout)/feeds/[id]/logs/LogsTable.tsx`

- [ ] **Step 1: LogsTable (client)** — Create `logs/LogsTable.tsx`:

```tsx
"use client";
import React, { useState } from "react";
import type { FeedRunRow, FeedRunEventRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { fetchRunEvents } from "./actions";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" }> = {
  success: { label: "Başarılı", variant: "success" },
  running: { label: "Çalışıyor", variant: "secondary" },
  error: { label: "Hata", variant: "destructive" },
};
const TYPE_LABEL: Record<string, string> = {
  skipped_no_match: "Eşleşme yok", skipped_rule: "Kuralla atlandı", skipped_no_value: "MatchValue boş",
  mapping_failed: "Eşleştirme başarısız", http_error: "HTTP hatası", parse_error: "Ayrıştırma hatası", error: "Hata",
};

export function LogsTable({ feedId, runs }: { feedId: string; runs: FeedRunRow[] }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<FeedRunEventRow[]>([]);
  const [loading, setLoading] = useState(false);

  const openRun = async (runId: string) => {
    setOpen(true); setLoading(true); setEvents([]);
    try { setEvents(await fetchRunEvents(feedId, runId)); } finally { setLoading(false); }
  };

  const fmt = (d: Date | string) => new Date(d).toLocaleString("tr-TR");
  const columns: SimpleColumn<FeedRunRow>[] = [
    { id: "started", header: "Zaman", sortValue: (r) => new Date(r.startedAt).getTime(), cell: (r) => fmt(r.startedAt) },
    { id: "trigger", header: "Tetikleyen", sortValue: (r) => r.trigger, cell: (r) => (r.trigger === "manual" ? "Manuel" : "Zamanlı") },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => { const s = STATUS[r.status] ?? STATUS.running; return <Badge variant={s.variant}>{s.label}</Badge>; } },
    { id: "read", header: "Okunan", sortValue: (r) => r.readCount, cell: (r) => r.readCount },
    { id: "ins", header: "Eklenen", sortValue: (r) => r.insertedCount, cell: (r) => r.insertedCount },
    { id: "upd", header: "Güncellenen", sortValue: (r) => r.updatedCount, cell: (r) => r.updatedCount },
    { id: "skip", header: "Atlanan", sortValue: (r) => r.skippedCount, cell: (r) => r.skippedCount },
    { id: "__act", header: "", className: "text-right", cell: (r) => <Button variant="outline" size="sm" onClick={() => openRun(r.id)}>Detay</Button> },
  ];

  return (
    <>
      <SimpleGrid rows={runs} getRowId={(r) => r.id} columns={columns}
        searchText={(r) => `${r.trigger} ${r.status}`} searchPlaceholder="Log ara..."
        emptyText="Son 14 günde çalıştırma kaydı yok." />
      <Modal open={open} onClose={() => setOpen(false)} title="Çalıştırma Detayı (sorunlar)">
        {loading ? <p className="text-sm text-muted-foreground">Yükleniyor…</p>
          : events.length === 0 ? <p className="text-sm text-muted-foreground">Bu çalıştırmada sorunlu kayıt yok.</p>
          : (
            <div className="space-y-1.5">
              {events.map((e) => (
                <div key={e.id} className="rounded border p-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge variant={e.level === "error" ? "destructive" : "secondary"}>{TYPE_LABEL[e.type] ?? e.type}</Badge>
                    {e.productRef && <span className="font-mono text-xs">{e.productRef}</span>}
                  </div>
                  <p className="mt-1 text-muted-foreground">{e.message}</p>
                </div>
              ))}
            </div>
          )}
      </Modal>
    </>
  );
}
```

- [ ] **Step 2: actions (run events fetch)** — Create `logs/actions.ts`:

```ts
"use server";
import { listFeedRunEvents, type FeedRunEventRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchRunEvents(_feedId: string, runId: string): Promise<FeedRunEventRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listFeedRunEvents(tid, runId);
}
```

- [ ] **Step 3: Loglar page (server)** — Create `logs/page.tsx`:

```tsx
import { notFound, redirect } from "next/navigation";
import { getFeed, listFeedRuns } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { LogsTable } from "./LogsTable";

export const dynamic = "force-dynamic";

export default async function FeedLogsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const runs = await listFeedRuns(tid, id, 14);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card>
        <CardHeader><CardTitle>Loglar <span className="text-sm font-normal text-muted-foreground">(son 14 gün)</span></CardTitle></CardHeader>
        <CardContent><LogsTable feedId={id} runs={runs} /></CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Build**

Run: `pnpm --filter @velocity/web build`
Expected: başarılı; `/feeds/[id]/logs` listelenir.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(feeds): Loglar sekmesi — çalıştırma özetleri grid + sorun detayları"
```

---

### Task 8: Uçtan uca doğrulama + Geliştirme Notları

**Files:**
- Modify: (varsa) Geliştirme Notları kaydı / `dev_notes`

- [ ] **Step 1: Tüm DB testleri**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-pipeline.test.ts test/feeds-runs.test.ts test/feeds-transforms.test.ts`
Expected: hepsi PASS.

- [ ] **Step 2: Web build**

Run: `pnpm --filter @velocity/web build`
Expected: başarılı; `/feeds/[id]/operations`, `/feeds/[id]/logs`, `/feeds/[id]/run` route'ları var.

- [ ] **Step 3: Manuel doğrulama (opsiyonel, dev server)** — Bir feed'de İşlemler → Manuel Tetikle → popup ilerleme + özet; Loglar'da kayıt görünür. Paketinde `manual_trigger` yoksa buton pasif.

- [ ] **Step 4: Geliştirme Notları** — Mevcut "Geliştirme Notları" kaydı deseni varsa bir giriş ekle: "Feed loglama + İşlemler (manuel tetikleme, canlı ilerleme), 14 gün retention".

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "chore(feeds): loglama+işlemler doğrulama ve notlar"
```

---

## Self-Review Notları
- **Spec kapsamı:** A→Task 3, B→Task 2, C→Task 1+4, D→Task 5+6, E→Task 6+7, F→Task 1/2 testleri. Tümü karşılandı.
- **Tip tutarlılığı:** `RunEventType`, `FeedRunRow`, `FeedRunEventRow`, `EvalOutcome`, `RunProgress` tek yerde tanımlı ve tüketicilerde aynı isimle kullanıldı. `evaluateProduct` imzası Task 1 ↔ Task 4 aynı.
- **Retention:** purge hem çalıştırma başında (engine) hem sorgu filtresinde (listFeedRuns days=14).
- **Paket kilidi:** UI buton pasif + route 403 (çift kapı).
