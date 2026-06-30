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
