# Ölçeklenebilir Feed İçe Alma — Faz 1 (Streaming + Batch) Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Feed çalıştırmasını sabit bellekli streaming XML okuma + toplu bulk upsert'e çevirerek 1M+ ürünü web sürecini boğmadan işlemek (Faz 1; worker/kuyruk Faz 2).

**Architecture:** `saxes` ile XML akışı tek tek ürün düğümüne çözülür (sabit bellek), her ürün mevcut `flatten`+`evaluateProduct`'tan geçer, ~1000'lik partilerde tek `INSERT … ON CONFLICT … WHERE data_hash IS DISTINCT FROM excluded.data_hash` ile yazılır (değişmeyen atlanır). İlerleme parti başına (bayt-% veya işlenen sayısı) yield edilir.

**Tech Stack:** saxes (streaming SAX), Drizzle (multi-row upsert + RETURNING xmax), Postgres UNIQUE index, Next route handler stream, Vitest + Testcontainers.

---

### Task 1: `saxes` bağımlılığı + streaming ürün ayrıştırıcı (`streamProducts`)

FXP'nin tüm dökümanı belleğe alması yerine, ürünü tek tek emit eden sabit-bellekli akış. Çıktı nesnesi FXP ile **parite** olmalı (mapping'ler örnek gezginiyle FXP'den kuruldu).

**Files:**
- Modify: `apps/web/package.json` (dependency: saxes)
- Create: `apps/web/src/lib/feeds/xmlStream.ts`
- Test: `apps/web/src/lib/feeds/xmlStream.test.ts`

- [ ] **Step 1: saxes kur**

Run: `pnpm --filter @velocity/web add saxes`
Expected: `package.json`'a `saxes` eklenir, kurulum biter. (Bu ortamda `pnpm add` takılırsa: süreci kontrol et, store lock'u bekle; gerekiyorsa tek seferlik `pnpm install` ile tamamla.)

- [ ] **Step 2: Failing test** — Create `apps/web/src/lib/feeds/xmlStream.test.ts`:

```ts
import { expect, test } from "vitest";
import { streamProducts } from "./xmlStream";
import { flatten, parseProducts } from "./xml";

function toWebStream(s: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  // 16 byte'lık parçalara böl — chunk sınırlarının ortasında etiket bölünmesini test eder.
  const bytes = enc.encode(s);
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= bytes.length) { controller.close(); return; }
      controller.enqueue(bytes.slice(i, i + 16)); i += 16;
    },
  });
}

const XML = `<Root><Products>
  <Product><Sku>SKU1</Sku><Name>Kupa Mavi</Name><Price unit="USD">100,50</Price>
    <Images><Image>a.jpg</Image><Image>b.jpg</Image></Images></Product>
  <Product><Sku>SKU2</Sku><Name>Kupa Kırmızı</Name><Price unit="TRY">80</Price></Product>
</Products></Root>`;

test("streamProducts FXP ile parite ürünler üretir", async () => {
  const got: Record<string, unknown>[] = [];
  await streamProducts(toWebStream(XML), "Product", (p) => { got.push(p); });
  expect(got.length).toBe(2);

  // Parite: streamProducts(obj) → flatten, FXP product → flatten aynı olmalı
  const fxp = parseProducts(XML, "Products.Product", 100).products;
  expect(fxp.length).toBe(2);
  for (let i = 0; i < 2; i++) {
    const a = flatten(got[i]).sort((x, y) => x.path.localeCompare(y.path));
    const b = [...fxp[i].fields].sort((x, y) => x.path.localeCompare(y.path));
    expect(a).toEqual(b);
  }
});
```

- [ ] **Step 3: Test FAIL gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/feeds/xmlStream.test.ts`
Expected: FAIL — `streamProducts` yok.

- [ ] **Step 4: `streamProducts` implement et** — Create `apps/web/src/lib/feeds/xmlStream.ts`:

```ts
import { SaxesParser } from "saxes";

type Frame = { obj: Record<string, unknown>; text: string; rich: boolean };

const newFrame = (attrs: Record<string, string>): Frame => {
  const obj: Record<string, unknown> = {};
  let rich = false;
  for (const [k, v] of Object.entries(attrs)) { obj[`@_${k}`] = v; rich = true; }
  return { obj, text: "", rich };
};

const attach = (parent: Frame, key: string, val: unknown) => {
  if (key in parent.obj) {
    const ex = parent.obj[key];
    if (Array.isArray(ex)) ex.push(val); else parent.obj[key] = [ex, val];
  } else parent.obj[key] = val;
  parent.rich = true;
};

/**
 * XML akışını tek tek ürün düğümüne çözer (sabit bellek). Çıktı nesnesi fast-xml-parser
 * (ignoreAttributes:false, attributeNamePrefix:"@_", trimValues:true) ile paritedir.
 * @param productTag Ürün düğümünün etiket adı (productNodePath'in yaprağı, ör. "Product").
 */
export async function streamProducts(
  body: ReadableStream<Uint8Array>,
  productTag: string,
  onProduct: (obj: Record<string, unknown>) => void | Promise<void>,
  onBytes?: (deltaBytes: number) => void,
): Promise<void> {
  const parser = new SaxesParser();
  let capturing = false;
  let stack: Frame[] = [];
  const pending: Record<string, unknown>[] = [];
  let parseErr: Error | null = null;

  parser.on("error", (e) => { parseErr = e as Error; });
  parser.on("opentag", (tag) => {
    const attrs = tag.attributes as Record<string, string>;
    if (!capturing) { if (tag.name === productTag) { capturing = true; stack = [newFrame(attrs)]; } return; }
    stack.push(newFrame(attrs));
  });
  parser.on("text", (t) => { if (capturing && stack.length) stack[stack.length - 1].text += t; });
  parser.on("closetag", (tag) => {
    if (!capturing) return;
    const frame = stack.pop()!;
    const text = frame.text.trim();
    if (stack.length === 0) { capturing = false; pending.push(frame.obj); return; }
    let value: unknown;
    if (frame.rich) { if (text !== "") frame.obj["#text"] = text; value = frame.obj; } else value = text;
    attach(stack[stack.length - 1], tag.name, value);
  });

  const reader = body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onBytes?.(value.byteLength);
    parser.write(decoder.decode(value, { stream: true }));
    if (parseErr) throw parseErr;
    for (const p of pending) await onProduct(p);
    pending.length = 0;
  }
  parser.close();
  if (parseErr) throw parseErr;
  for (const p of pending) await onProduct(p);
}
```

- [ ] **Step 5: Test PASS**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/feeds/xmlStream.test.ts`
Expected: PASS (2 ürün, FXP paritesi).

> Vitest yoksa apps/web'de: bu test dosyası ilk web testi olabilir. `pnpm --filter @velocity/web exec vitest run ...` çalışmazsa, kök `vitest` ile `apps/web/src/lib/feeds/xmlStream.test.ts` hedefleyin; gerekiyorsa apps/web'e minimal `vitest` devDependency + `vitest.config.ts` ekleyin (node ortamı).

- [ ] **Step 6: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/lib/feeds/xmlStream.ts apps/web/src/lib/feeds/xmlStream.test.ts
git commit -m "feat(feeds): saxes ile sabit-bellekli streaming XML ürün ayrıştırıcı (FXP parite)"
```

---

### Task 2: Toplu bulk upsert + UNIQUE index

**Files:**
- Modify: `packages/db/src/schema/feeds.ts` (matchIdx → uniqueIndex)
- Modify: `packages/db/src/feeds-products.ts` (bulkUpsertFeedProducts)
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/feeds-products-bulk.test.ts`
- Migration: drizzle generate + migrate

- [ ] **Step 1: UNIQUE index** — `packages/db/src/schema/feeds.ts`: dosyanın en üstündeki import'a `uniqueIndex` ekle (`import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";`), sonra `feedProducts` tanımındaki matchIdx satırını değiştir:

```ts
}, (t) => ({
  feedIdx: index("feed_products_feed_idx").on(t.feedId),
  matchIdx: uniqueIndex("feed_products_match_uniq").on(t.feedId, t.matchValue),
}));
```

- [ ] **Step 2: `bulkUpsertFeedProducts`** — `packages/db/src/feeds-products.ts`: en üstte `import { sql } from "drizzle-orm";` olduğundan emin ol (yoksa ekle), dosyaya ekle:

```ts
export interface BulkUpsertResult { inserted: number; updated: number; skipped: number }

/** Çok-satırlı ON CONFLICT upsert: dataHash değişmeyen satırlar güncellenmez (atlanır). */
export async function bulkUpsertFeedProducts(tenantId: string, inputs: FeedProductInput[]): Promise<BulkUpsertResult> {
  if (inputs.length === 0) return { inserted: 0, updated: 0, skipped: 0 };
  // Parti-içi dedupe (aynı matchValue ON CONFLICT'te iki kez satır etkileyemez) — son kazanır.
  const byMv = new Map<string, FeedProductInput>();
  for (const i of inputs) byMv.set(i.matchValue, i);
  const rows = [...byMv.values()];
  const dupSkipped = inputs.length - rows.length;

  return withTenant(tenantId, async (tx) => {
    const values = rows.map((r) => ({
      tenantId, feedId: r.feedId, supplierId: r.supplierId ?? null, matchValue: r.matchValue,
      gtin: r.gtin ?? null, name: r.name ?? null, sku: r.sku ?? null, mpn: r.mpn ?? null, brand: r.brand ?? null,
      description: r.description ?? null, shortDescription: r.shortDescription ?? null,
      price: r.price ?? null, priceConverted: r.priceConverted ?? null, currency: r.currency ?? null, vat: r.vat ?? null,
      stock: r.stock ?? null, minOrder: r.minOrder ?? null, maxOrder: r.maxOrder ?? null, stockUnit: r.stockUnit ?? null,
      en: r.en ?? null, boy: r.boy ?? null, yukseklik: r.yukseklik ?? null, genislik: r.genislik ?? null,
      weight: r.weight ?? null, extraShipping: r.extraShipping ?? null,
      images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null,
    }));

    const ret = await tx.insert(schema.feedProducts).values(values)
      .onConflictDoUpdate({
        target: [schema.feedProducts.feedId, schema.feedProducts.matchValue],
        set: {
          supplierId: sql`excluded.supplier_id`, gtin: sql`excluded.gtin`, name: sql`excluded.name`,
          sku: sql`excluded.sku`, mpn: sql`excluded.mpn`, brand: sql`excluded.brand`,
          description: sql`excluded.description`, shortDescription: sql`excluded.short_description`,
          price: sql`excluded.price`, priceConverted: sql`excluded.price_converted`, currency: sql`excluded.currency`,
          vat: sql`excluded.vat`, stock: sql`excluded.stock`, minOrder: sql`excluded.min_order`,
          maxOrder: sql`excluded.max_order`, stockUnit: sql`excluded.stock_unit`, en: sql`excluded.en`,
          boy: sql`excluded.boy`, yukseklik: sql`excluded.yukseklik`, genislik: sql`excluded.genislik`,
          weight: sql`excluded.weight`, extraShipping: sql`excluded.extra_shipping`, images: sql`excluded.images`,
          status: sql`excluded.status`, dataHash: sql`excluded.data_hash`, updatedAt: sql`now()`,
        },
        setWhere: sql`${schema.feedProducts.dataHash} IS DISTINCT FROM excluded.data_hash`,
      })
      .returning({ inserted: sql<boolean>`(xmax = 0)` });

    const inserted = ret.filter((r) => r.inserted).length;
    const updated = ret.length - inserted;
    const skipped = rows.length - ret.length + dupSkipped;
    return { inserted, updated, skipped };
  });
}
```

- [ ] **Step 3: Export** — `packages/db/src/index.ts`: feeds-products satırını güncelle:

```ts
export { upsertFeedProduct, bulkUpsertFeedProducts, listFeedProductsPage, countFeedProducts } from "./feeds-products";
export type { FeedProductRow, FeedProductInput, FeedProductsPageQuery, UpsertResult, BulkUpsertResult } from "./feeds-products";
```

- [ ] **Step 4: Migration üret + uygula**

```bash
pnpm --filter @velocity/db generate
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate
```
Expected: `(feed_id, match_value)` UNIQUE index'i oluşturan migration üretilir + uygulanır. (Eski non-unique `feed_products_match_idx` düşer.)

- [ ] **Step 5: Failing test** — Create `packages/db/test/feeds-products-bulk.test.ts` (harness deseni feeds-mappings.test.ts'ten):

```ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb; let tenantId = ""; let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-bulk", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "T" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "F", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("bulkUpsert insert/update/skip + parti-içi dedupe", async () => {
  const { bulkUpsertFeedProducts } = await import("../src/feeds-products");
  const mk = (mv: string, name: string, hash: string) => ({ feedId, matchValue: mv, name, dataHash: hash });

  // İlk parti: 2 yeni + 1 parti-içi dup (SKU1 iki kez)
  const r1 = await bulkUpsertFeedProducts(tenantId, [mk("SKU1", "A", "h1"), mk("SKU1", "A2", "h1b"), mk("SKU2", "B", "h2")]);
  expect(r1.inserted).toBe(2);
  expect(r1.skipped).toBe(1); // parti-içi dedupe

  // İkinci parti: SKU1 hash aynı → atlanır; SKU2 hash değişti → güncellenir; SKU3 yeni
  const r2 = await bulkUpsertFeedProducts(tenantId, [mk("SKU1", "A2", "h1b"), mk("SKU2", "B2", "h2new"), mk("SKU3", "C", "h3")]);
  expect(r2.inserted).toBe(1);
  expect(r2.updated).toBe(1);
  expect(r2.skipped).toBe(1);
});
```

- [ ] **Step 6: Test PASS**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-products-bulk.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/schema/feeds.ts packages/db/src/feeds-products.ts packages/db/src/index.ts packages/db/migrations packages/db/test/feeds-products-bulk.test.ts
git commit -m "feat(db): toplu bulk upsert (ON CONFLICT, dataHash skip) + (feed_id,match_value) UNIQUE"
```

---

### Task 3: runEngine'i streaming + batch'e çevir

**Files:**
- Modify: `apps/web/src/lib/feeds/runEngine.ts`

- [ ] **Step 1: runEngine yeniden yaz** — `apps/web/src/lib/feeds/runEngine.ts` içeriğini şununla değiştir:

```ts
import {
  getFeed, getFeedAuthPassword, updateFeed, listMappings, getRulesWithConditions, getTryRate,
  bulkUpsertFeedProducts, evaluateProduct, createFeedRun, finishFeedRun, addFeedRunEvent, purgeFeedRunsOlderThan,
  type PField, type RunTrigger, type RunEventType, type FeedProductInput,
} from "@velocity/db";
import { flatten } from "@/lib/feeds/xml";
import { streamProducts } from "@/lib/feeds/xmlStream";

export interface RunSummary { total: number; inserted: number; updated: number; skipped: number }
export type RunProgress =
  | { type: "progress"; processed: number; bytesPct: number | null; currentRef: string }
  | { type: "done"; summary: RunSummary }
  | { type: "error"; message: string };

const SKIP_MSG: Record<string, string> = {
  mapping_failed: "Eşleştirme uygulanamadı (zorunlu alan boş).",
  skipped_rule: "Filtre kuralı ürünü atladı.",
  skipped_no_value: "Eşleştirme değeri (matchValue) boş.",
};
const MAX_EVENTS = 500;

export async function* runFeedPipeline(tid: string, feedId: string, trigger: RunTrigger = "manual"): AsyncGenerator<RunProgress> {
  await purgeFeedRunsOlderThan(tid, 14);
  const feed = await getFeed(tid, feedId);
  if (!feed) { yield { type: "error", message: "Feed bulunamadı." }; return; }
  if (!feed.xmlUrl) { yield { type: "error", message: "XML URL tanımlı değil." }; return; }
  const productTag = (feed.productNodePath ?? "").split(".").pop() ?? "";
  if (!productTag) { yield { type: "error", message: "Ürün Bloğu yolu tanımlı değil (Eşleştirme sekmesinden seçin)." }; return; }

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

    let res: Response;
    try {
      res = await fetch(feed.xmlUrl, { headers });
      if (!res.ok || !res.body) { await fail("http_error", `HTTP ${res.status}`); yield { type: "error", message: `HTTP ${res.status}` }; return; }
    } catch (e) { const m = (e as Error).message; await fail("http_error", m); yield { type: "error", message: m }; return; }

    const mappings = await listMappings(tid, feedId);
    const rules = await getRulesWithConditions(tid, feedId);
    let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }

    const totalBytes = Number(res.headers.get("content-length") || 0);
    const batchSize = feed.productBatchSize && feed.productBatchSize > 0 ? feed.productBatchSize : 1000;
    let bytesRead = 0, processed = 0, inserted = 0, updated = 0, skipped = 0, eventCount = 0, lastRef = "";
    let buffer: FeedProductInput[] = [];

    // Generator içinde stream callback'lerinden yield edemeyiz; ilerlemeyi kuyruğa koyup aralarda yield ederiz.
    const progressQueue: RunProgress[] = [];

    const flush = async () => {
      if (buffer.length === 0) return;
      const r = await bulkUpsertFeedProducts(tid, buffer);
      inserted += r.inserted; updated += r.updated; skipped += r.skipped;
      buffer = [];
      const bytesPct = totalBytes > 0 ? Math.min(99, Math.round((bytesRead / totalBytes) * 100)) : null;
      progressQueue.push({ type: "progress", processed, bytesPct, currentRef: lastRef });
    };

    let streamErr: Error | null = null;
    const consume = streamProducts(
      res.body!, productTag,
      async (obj) => {
        processed++;
        const fields = flatten(obj) as PField[];
        const out = evaluateProduct(fields, mappings, rules, { feedId, supplierId: feed.supplierId, fallbackCurrency: feed.fallbackCurrency, rate });
        if (out.kind === "skip") {
          skipped++; lastRef = out.ref || out.snapshot.name || "";
          if (eventCount < MAX_EVENTS) {
            eventCount++;
            await addFeedRunEvent(tid, {
              runId, feedId, level: "warn", type: out.reason, productRef: out.ref || null,
              productName: out.snapshot.name, productSku: out.snapshot.sku, productPrice: out.snapshot.price, productStock: out.snapshot.stock,
              message: SKIP_MSG[out.reason] ?? out.reason,
            });
          }
        } else {
          lastRef = out.input.matchValue;
          buffer.push(out.input);
          if (buffer.length >= batchSize) await flush();
        }
      },
      (delta) => { bytesRead += delta; },
    ).catch((e) => { streamErr = e as Error; });

    // Akış ilerledikçe biriken progress olaylarını periyodik yield et.
    while (true) {
      const finished = await Promise.race([consume.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 250))]);
      while (progressQueue.length) yield progressQueue.shift()!;
      if (finished) break;
    }
    if (streamErr) { const m = "XML ayrıştırılamadı: " + streamErr.message; await fail("parse_error", m); yield { type: "error", message: m }; return; }

    await flush();
    while (progressQueue.length) yield progressQueue.shift()!;

    await updateFeed(tid, feedId, {});
    await finishFeedRun(tid, runId, { status: "success", readCount: processed, insertedCount: inserted, updatedCount: updated, skippedCount: skipped, errorCount: 0 });
    yield { type: "done", summary: { total: processed, inserted, updated, skipped } };
  } catch (e) {
    const m = (e as Error).message;
    await finishFeedRun(tid, runId, { status: "error", readCount: 0, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 1, errorMessage: m });
    yield { type: "error", message: m };
  }
}
```

- [ ] **Step 2: Tip kontrolü**

Run: `pnpm --filter @velocity/web exec tsc --noEmit`
Expected: hata yok. (runFeedNow wrapper'ı done event'inden inserted/updated/skipped okumaya devam eder — değişmez.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/feeds/runEngine.ts
git commit -m "feat(feeds): runEngine streaming parse + batch bulk upsert (sabit bellek, hızlı yazma)"
```

---

### Task 4: İlerleme popup'ını yeni progress şekline uyarla

`progress` artık `{ processed, bytesPct, currentRef }` (streaming'de toplam baştan bilinmez).

**Files:**
- Modify: `apps/web/src/app/(with-layout)/feeds/[id]/operations/ManualTrigger.tsx`

- [ ] **Step 1: Popup state + render** — `ManualTrigger.tsx`'te `index/total` yerine `processed/bytesPct` kullan. İlgili bölümleri değiştir:

İçerik state'leri:
```tsx
  const [processed, setProcessed] = useState(0);
  const [bytesPct, setBytesPct] = useState<number | null>(null);
  const [current, setCurrent] = useState("");
```
`start` içindeki reset ve event işleme:
```tsx
    setOpen(true); setRunning(true); setSummary(null); setErr(null); setProcessed(0); setBytesPct(null); setCurrent("");
```
```tsx
          const ev = JSON.parse(line) as
            | { type: "progress"; processed: number; bytesPct: number | null; currentRef: string }
            | { type: "done"; summary: Summary }
            | { type: "error"; message: string };
          if (ev.type === "progress") { setProcessed(ev.processed); setBytesPct(ev.bytesPct); setCurrent(ev.currentRef); }
          else if (ev.type === "done") setSummary(ev.summary);
          else if (ev.type === "error") setErr(ev.message);
```
Progress bar + sayaç (belirsiz/bayt-%):
```tsx
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            {bytesPct == null
              ? <div className="h-full w-1/3 animate-pulse bg-primary" />
              : <div className="h-full bg-primary transition-all" style={{ width: `${bytesPct}%` }} />}
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">İşlenen: {processed}</span>
            <span className="font-medium">{bytesPct == null ? "" : `%${bytesPct}`}</span>
          </div>
          {current && <p className="truncate text-sm">Okunan: <span className="font-mono">{current}</span></p>}
```
`Summary` arabirimi aynı kalır (`{ total, inserted, updated, skipped }`).

- [ ] **Step 2: Build**

Run: `pnpm --filter @velocity/web build`
Expected: başarılı.

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/(with-layout)/feeds/[id]/operations/ManualTrigger.tsx"
git commit -m "feat(feeds): ilerleme popup'ı streaming için bayt-% / işlenen sayısı"
```

---

### Task 5: Uçtan uca doğrulama

**Files:** (sadece doğrulama)

- [ ] **Step 1: Tüm ilgili testler**

Run: `pnpm --filter @velocity/db exec vitest run test/feeds-pipeline.test.ts test/feeds-runs.test.ts test/feeds-products-bulk.test.ts test/feeds-transforms.test.ts`
Expected: hepsi PASS.

- [ ] **Step 2: streamProducts testi**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/feeds/xmlStream.test.ts`
Expected: PASS.

- [ ] **Step 3: Web build**

Run: `pnpm --filter @velocity/web build`
Expected: başarılı; `/feeds/[id]/run`, `/feeds/[id]/operations`, `/feeds/[id]/logs` mevcut.

- [ ] **Step 4: Manuel duman testi (opsiyonel)** — Büyük-ish bir XML feed'inde İşlemler → Manuel Tetikle: bellek şişmeden ilerleme akar; ikinci çalıştırmada değişmeyen ürünler "Atlanan"da; Loglar kayıtlar.

- [ ] **Step 5: Commit (gerekiyorsa)**

```bash
git add -A && git commit -m "chore(feeds): faz 1 streaming ingest doğrulama" || true
```

---

## Self-Review Notları
- **Spec kapsamı (Faz 1):** §1 streaming parse→Task 1; §2 streaming indirme→Task 3 (fetch body→streamProducts); §3 bulk upsert+UNIQUE→Task 2; §4 runEngine→Task 3; §5 ilerleme→Task 4; §6 log cap (MAX_EVENTS=500)→Task 3; §7 örnek önizleme dokunulmadı. Testler→Task 1/2/5.
- **Tip tutarlılığı:** `RunProgress.progress` artık `{processed,bytesPct,currentRef}` — Task 3 (üretici) ↔ Task 4 (tüketici) aynı. `bulkUpsertFeedProducts`/`BulkUpsertResult` Task 2 ↔ Task 3 aynı imza. `streamProducts(body,tag,onProduct,onBytes)` Task 1 ↔ Task 3 aynı.
- **dataHash:** bulk upsert `IS DISTINCT FROM excluded.data_hash` ile değişmeyen atlanır (hızlı tekrar çalıştırma).
- **Parti-içi dedupe:** ON CONFLICT "ikinci kez satır" hatasına karşı matchValue ile dedupe (Task 2).
- **Faz 2/3** ayrı planlara bırakıldı (worker+kuyruk, poll'lü ilerleme).
```
