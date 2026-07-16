import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-runs", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("feed run + event yaşam döngüsü ve 14 gün purge", async () => {
  const {
    createFeedRun, finishFeedRun, addFeedRunEvent, listFeedRuns, listFeedRunEvents, purgeFeedRunsOlderThan,
  } = await import("../src/feeds-runs");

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
  expect(events[0].productRef).toBe("SKU1");

  // purge 0 gün → her şey silinir (cascade event'ler de)
  await purgeFeedRunsOlderThan(tenantId, 0);
  expect((await listFeedRuns(tenantId, feedId)).length).toBe(0);
  expect((await listFeedRunEvents(tenantId, runId)).length).toBe(0);
});

test("progress yaz + getLatestFeedRun", async () => {
  const { createFeedRun, updateFeedRunProgress, getLatestFeedRun } = await import("../src/feeds-runs");
  const runId = await createFeedRun(tenantId, feedId, "manual");
  await updateFeedRunProgress(tenantId, runId, { processedCount: 42, totalBytes: 1000, lastRef: "SKU42" });
  const latest = await getLatestFeedRun(tenantId, feedId);
  expect(latest?.processedCount).toBe(42);
  expect(latest?.lastRef).toBe("SKU42");
});

test("kaynak tüketimi: müşteri ve feed bazlı süre/ürün/bayt toplamları", async () => {
  const { createFeedRun, finishFeedRun, feedResourceUsageByTenant, feedResourceUsageByFeed } = await import("../src/feeds-runs");
  const { schema } = await import("../src/index");
  const { eq } = await import("drizzle-orm");

  // İki bitmiş run: süreleri elle set edilir (30 sn + 90 sn = 120 sn)
  const mk = async (sec: number, read: number, bytes: number, status: "success" | "error") => {
    const id = await createFeedRun(tenantId, feedId, "manual");
    await finishFeedRun(tenantId, id, { status, readCount: read, insertedCount: 0, updatedCount: 0, skippedCount: 0, errorCount: 0 });
    const started = new Date(Date.now() - sec * 1000);
    await h.db.update(schema.feedRuns)
      .set({ startedAt: started, finishedAt: new Date(), totalBytes: bytes })
      .where(eq(schema.feedRuns.id, id));
    return id;
  };
  await mk(30, 100, 1_000_000, "success");
  await mk(90, 400, 3_000_000, "error");

  const from = new Date(Date.now() - 864e5), to = new Date(Date.now() + 60_000);

  const byTenant = await feedResourceUsageByTenant({ from, to });
  const t = byTenant.find((r) => r.key === tenantId)!;
  expect(t).toBeTruthy();
  expect(t.runs).toBeGreaterThanOrEqual(2);
  expect(Math.round(t.totalSec)).toBeGreaterThanOrEqual(120); // 30 + 90
  expect(t.products).toBeGreaterThanOrEqual(500);             // 100 + 400
  expect(t.bytes).toBeGreaterThanOrEqual(4_000_000);
  expect(t.errorRuns).toBeGreaterThanOrEqual(1);
  expect(t.lastRunAt).toBeTruthy();

  const byFeed = await feedResourceUsageByFeed({ from, to });
  const f = byFeed.find((r) => r.key === feedId)!;
  expect(f).toBeTruthy();
  expect(f.label).toBe("Feed");
  expect(f.tenantName).toBe("Acme"); // feed satırında müşteri adı görünür
  expect(Math.round(f.totalSec)).toBeGreaterThanOrEqual(120);

  // Aralık dışı → boş
  const old = await feedResourceUsageByTenant({ from: new Date(Date.now() - 40 * 864e5), to: new Date(Date.now() - 30 * 864e5) });
  expect(old.find((r) => r.key === tenantId)).toBeUndefined();
});
