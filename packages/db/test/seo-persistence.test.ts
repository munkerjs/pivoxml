import { beforeAll, afterAll, test, expect } from "vitest";
import { sql, eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { withTenant } from "../src/client";
import { tenants } from "../src/schema/foundation";
import {
  masterStockCards,
  supplierFeeds,
  feedProducts,
} from "../src/schema/feeds";
import { suppliers } from "../src/schema/app";
import { channels, mscPublications } from "../src/schema/channels";
import { seoCalls, seoItems, seoPlans } from "../src/schema/seo";
import {
  createSeoPlan,
  updateSeoDraftPlan,
  deleteSeoPlan,
  listSeoPlans,
  approveSeoPlan,
  selectSeoProducts,
  resolveSeoSelection,
  getSeoPlan,
  claimSeoItem,
  reserveSeoCall,
  settleSeoCall,
  controlSeoPlan,
  updateSeoItem,
  saveSeoItemContent,
  saveSeoTemplate,
  listSeoTemplates,
} from "../src/seo";
import type { SeoPlanConfig } from "../src/seo-types";
let h: TestDb;
let a: string, b: string, product: string, other: string;
const config = (ids: string[]): SeoPlanConfig => ({
  selection: {
    mode: "explicit",
    filter: { kind: "group", op: "and", children: [] },
    includeIds: ids,
    excludeIds: [],
  },
  fields: { metaDescription: "rewrite" },
  useSupplierSource: true,
  method: "direct",
  prompt: { text: "Gerçekleri koru", version: 1 },
  model: {
    provider: "openai",
    model: "test",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 2,
    maxOutputTokens: 1000,
    capturedAt: new Date().toISOString(),
  },
  budgetUsd: 1,
  schedule: {
    startAt: "2026-01-01T00:00:00Z",
    endAt: "2030-01-01T00:00:00Z",
    timezone: "Europe/Istanbul",
    workStartHour: 0,
    workEndHour: 24,
  },
  targetKeywords: [],
  internalLinks: [],
});
beforeAll(async () => {
  h = await startTestDb();
  [a, b] = await Promise.all(
    ["seo-a", "seo-b"].map(
      async (slug) =>
        (await h.db.insert(tenants).values({ name: slug, slug }).returning())[0]
          .id,
    ),
  );
  product = await withTenant(
    a,
    async (tx) =>
      (
        await tx
          .insert(masterStockCards)
          .values({
            tenantId: a,
            name: "IŞIK %_ İstanbul",
            sku: "001",
            shortDescription: "<p>&nbsp;</p>",
          })
          .returning()
      )[0].id,
  );
  other = await withTenant(
    b,
    async (tx) =>
      (
        await tx
          .insert(masterStockCards)
          .values({ tenantId: b, name: "Other", sku: "001" })
          .returning()
      )[0].id,
  );
});
afterAll(async () => {
  await h?.stop();
});
test("SQL literal wildcard, Turkish folding, empty HTML and tenant selection", async () => {
  const page = await selectSeoProducts(a, {
    kind: "condition",
    field: "name",
    op: "contains",
    value: "ışık %_",
  });
  expect(page.total).toBe(1);
  expect(page.rows[0].id).toBe(product);
  expect(
    (
      await selectSeoProducts(a, {
        kind: "condition",
        field: "shortDescription",
        op: "empty",
      })
    ).total,
  ).toBe(1);
  expect(
    (
      await resolveSeoSelection(a, {
        mode: "explicit",
        filter: { kind: "group", op: "and", children: [] },
        includeIds: [product, other, product],
        excludeIds: [],
      })
    ).total,
  ).toBe(1);
});
test("approval is idempotent and cross tenant cannot see plan or template", async () => {
  const plan = await createSeoPlan(a, {
    name: "Test",
    config: config([product]),
  });
  await Promise.all([
    approveSeoPlan(a, plan.id, 1, a),
    approveSeoPlan(a, plan.id, 1, a),
  ]);
  expect((await getSeoPlan(a, plan.id))?.items.total).toBe(1);
  expect(await getSeoPlan(b, plan.id)).toBeNull();
  await saveSeoTemplate(a, { name: "Özel", kind: "prompt", value: "Hello" });
  expect(await listSeoTemplates(b)).toHaveLength(0);
  await expect(
    withTenant(b, (tx) =>
      tx.insert(seoPlans).values({
        tenantId: a,
        name: "bad",
        config: config([product]),
        selection: {
          products: [],
          total: 0,
          filteredCount: 0,
          includedCount: 0,
          excludedCount: 0,
        },
      }),
    ),
  ).rejects.toThrow();
});
test("concurrent reservations cannot overspend; unknown holds reservation; settlement idempotent", async () => {
  const plan = await createSeoPlan(a, {
    name: "Budget",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claimed = (await claimSeoItem(a, item.id))!;
  expect(claimed).not.toBeNull();
  expect(await claimSeoItem(a, item.id)).toBeNull();
  const calls = await Promise.all(
    ["a", "b"].map((key) =>
      reserveSeoCall(a, {
        planId: plan.id,
        itemId: item.id,
        leaseToken: claimed.item.leaseToken!,
        stage: "generation",
        key,
        reservedUsd: 0.6,
      }),
    ),
  );
  expect(calls.filter(Boolean)).toHaveLength(1);
  const call = calls.find(Boolean)!;
  await settleSeoCall(a, call.id, { status: "unknown" });
  expect(Number((await getSeoPlan(a, plan.id))!.plan.reservedCostUsd)).toBe(
    0.6,
  );
  await settleSeoCall(a, call.id, {
    status: "settled",
    actualUsd: 0.2,
    inputTokens: 100,
    outputTokens: 20,
  });
  await settleSeoCall(a, call.id, { status: "settled", actualUsd: 0.2 });
  const detail = (await getSeoPlan(a, plan.id))!;
  expect(Number(detail.plan.knownCostUsd)).toBe(0.2);
  expect(Number(detail.plan.reservedCostUsd)).toBe(0);
  expect(detail.plan.status).toBe("budget_paused");
});
test("approval detects content changes but allows unrelated stock changes; CAS never overwrites concurrent content", async () => {
  const stale = await createSeoPlan(a, {
    name: "Stale",
    config: config([product]),
  });
  await withTenant(a, (tx) =>
    tx
      .update(masterStockCards)
      .set({ metaDescription: "Edit" })
      .where(eq(masterStockCards.id, product)),
  );
  await expect(approveSeoPlan(a, stale.id, 1, a)).rejects.toThrow("değişti");
  const plan = await createSeoPlan(a, {
    name: "CAS",
    config: config([product]),
  });
  await withTenant(a, (tx) =>
    tx
      .update(masterStockCards)
      .set({ stock: 10 })
      .where(eq(masterStockCards.id, product)),
  );
  await approveSeoPlan(a, plan.id, 1, a);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claim = (await claimSeoItem(a, item.id))!;
  await updateSeoItem(
    a,
    item.id,
    claim.item.leaseToken!,
    { generated: { metaDescription: "AI" }, stage: "save" },
    false,
  );
  await withTenant(a, (tx) =>
    tx
      .update(masterStockCards)
      .set({ metaDescription: "User" })
      .where(eq(masterStockCards.id, product)),
  );
  expect(await saveSeoItemContent(a, item.id, claim.item.leaseToken!)).toBe(
    false,
  );
  expect((await getSeoPlan(a, plan.id))!.items.rows[0].stage).toBe("review");
});
test("content save locks selected fields and paused plan cannot save", async () => {
  const plan = await createSeoPlan(a, {
    name: "Save",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claim = (await claimSeoItem(a, item.id))!;
  await updateSeoItem(
    a,
    item.id,
    claim.item.leaseToken!,
    { generated: { metaDescription: "Ready" }, stage: "save" },
    false,
  );
  await controlSeoPlan(a, plan.id, "pause");
  expect(await saveSeoItemContent(a, item.id, claim.item.leaseToken!)).toBe(
    false,
  );
  await controlSeoPlan(a, plan.id, "resume");
  expect(await saveSeoItemContent(a, item.id, claim.item.leaseToken!)).toBe(
    true,
  );
  const [msc] = await withTenant(a, (tx) =>
    tx.select().from(masterStockCards).where(eq(masterStockCards.id, product)),
  );
  expect(msc.metaDescription).toBe("Ready");
  expect(msc.lockedFields).toContain("metaDescription");
});

test("SQL site any/all uses same publication and snapshot excludes credentials", async () => {
  const [siteA, siteB] = await withTenant(a, async (tx) =>
    tx
      .insert(channels)
      .values([
        {
          tenantId: a,
          name: "A",
          type: "woocommerce",
          storeUrl: "https://a.test",
          consumerKey: "SECRET",
          settings: { webhookSecret: "SECRET" },
        },
        {
          tenantId: a,
          name: "B",
          type: "woocommerce",
          storeUrl: "https://b.test",
        },
      ])
      .returning(),
  );
  await withTenant(a, async (tx) =>
    tx.insert(mscPublications).values([
      {
        tenantId: a,
        mscId: product,
        channelId: siteA.id,
        wooProductId: 123,
        status: "published",
      },
      { tenantId: a, mscId: product, channelId: siteB.id, status: "draft" },
    ]),
  );
  expect(
    (
      await selectSeoProducts(a, {
        kind: "publication",
        channelIds: [siteA.id, siteB.id],
        match: "all",
        status: "published",
      })
    ).total,
  ).toBe(0);
  expect(
    (
      await selectSeoProducts(a, {
        kind: "publication",
        channelIds: [siteA.id, siteB.id],
        match: "any",
        status: "published",
      })
    ).total,
  ).toBe(1);
  expect(
    (
      await selectSeoProducts(a, {
        kind: "publication",
        channelIds: [siteB.id],
        match: "any",
        status: "not_published",
      })
    ).total,
  ).toBe(1);
  const selected = await selectSeoProducts(a, {
    kind: "publication",
    channelIds: [siteA.id],
    match: "all",
    status: "published",
  });
  expect(selected.rows[0].targets).toHaveLength(1);
  expect(JSON.stringify(selected.rows)).not.toContain("SECRET");
});

test("completed call key cannot reserve again; retry preserves verified targets and resets failed", async () => {
  const plan = await createSeoPlan(a, {
    name: "Retry",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claim = (await claimSeoItem(a, item.id))!;
  const input = {
    planId: plan.id,
    itemId: item.id,
    leaseToken: claim.item.leaseToken!,
    key: item.id + ":generation",
    stage: "generation" as const,
    reservedUsd: 0.1,
  };
  const call = (await reserveSeoCall(a, input))!;
  await settleSeoCall(a, call.id, { status: "settled", actualUsd: 0.05 });
  expect(await reserveSeoCall(a, input)).toBeNull();
  await updateSeoItem(a, item.id, claim.item.leaseToken!, {
    stage: "failed",
    generated: { metaDescription: "Done" },
    targetResults: [
      { publicationId: "a", status: "verified", attempts: 1 },
      { publicationId: "b", status: "failed", attempts: 3, error: "timeout" },
    ],
  });
  await controlSeoPlan(a, plan.id, "retry");
  const result = (await getSeoPlan(a, plan.id))!.items.rows[0];
  expect(result.stage).toBe("sync");
  expect(result.targetResults).toEqual([
    { publicationId: "a", status: "verified", attempts: 1 },
    { publicationId: "b", status: "pending", attempts: 0 },
  ]);
});

test("daily totals separate scheduled from actual local dates; stage filter is paginated SQL", async () => {
  const plan = await createSeoPlan(a, {
    name: "Daily",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a, ["2026-01-01T22:30:00Z"]);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claim = (await claimSeoItem(a, item.id))!;
  await updateSeoItem(a, item.id, claim.item.leaseToken!, {
    stage: "completed",
    finishedAt: new Date("2026-01-03T22:30:00Z"),
  });
  const detail = (await getSeoPlan(a, plan.id, {
    stage: "completed",
    sort: "stage",
    direction: "desc",
  }))!;
  expect(detail.items.total).toBe(1);
  expect(detail.daily).toEqual([
    { date: "2026-01-02", scheduled: 1, completed: 0, failed: 0, remaining: 0 },
    { date: "2026-01-04", scheduled: 0, completed: 1, failed: 0, remaining: 0 },
  ]);
  expect(
    (await getSeoPlan(a, plan.id, { stage: "pending" }))!.items.total,
  ).toBe(0);
});

test("monthly quota serializes across SEO plans and refusal does not reserve money", async () => {
  const [tenant] = await h.db
    .insert(tenants)
    .values({
      name: "Quota",
      slug: "seo-quota",
      limitOverrides: { maxAiRequestsPerMonth: 2 },
    })
    .returning();
  const [card] = await withTenant(tenant.id, (tx) =>
    tx
      .insert(masterStockCards)
      .values({
        tenantId: tenant.id,
        name: "Quota card",
        sku: "quota",
      })
      .returning(),
  );
  await h.db.execute(
    sql`insert into ai_usage_logs(tenant_id,feature,status,provider,model_id) values (${tenant.id}::uuid,'blog','ok','openai','test')`,
  );
  const requests = [];
  for (const name of ["Quota one", "Quota two"]) {
    const plan = await createSeoPlan(tenant.id, {
      name,
      config: config([card.id]),
    });
    await approveSeoPlan(tenant.id, plan.id, 1, tenant.id);
    const item = (await getSeoPlan(tenant.id, plan.id))!.items.rows[0];
    const claimed = (await claimSeoItem(tenant.id, item.id))!;
    requests.push({
      planId: plan.id,
      itemId: item.id,
      leaseToken: claimed.item.leaseToken!,
      stage: "generation" as const,
      key: `${item.id}-generation`,
      reservedUsd: 0.1,
    });
  }
  const calls = await Promise.all(
    requests.map((input) => reserveSeoCall(tenant.id, input)),
  );
  expect(calls.filter(Boolean)).toHaveLength(1);
  const refused = requests[calls.findIndex((call) => call === null)];
  const detail = (await getSeoPlan(tenant.id, refused.planId))!;
  expect(detail.plan.status).toBe("paused");
  expect(detail.plan.pauseReason).toContain("kotası");
  expect(Number(detail.plan.reservedCostUsd)).toBe(0);
  expect(detail.calls).toHaveLength(0);
  // Belirsiz ücretli istek kota yuvasını tutar; devam ikinci istek yaratmaz.
  await settleSeoCall(tenant.id, calls.find(Boolean)!.id, {
    status: "unknown",
  });
  await controlSeoPlan(tenant.id, refused.planId, "resume");
  expect(await reserveSeoCall(tenant.id, refused)).toBeNull();
  // Yeni kota yuvası açılınca SEO telemetry kaydı aynı çağrıyı iki kez tüketmez.
  await settleSeoCall(tenant.id, calls.find(Boolean)!.id, {
    status: "settled",
    actualUsd: 0.01,
  });
  await h.db.execute(
    sql`insert into ai_usage_logs(tenant_id,feature,status,provider,model_id) values (${tenant.id}::uuid,'seo-generation','ok','openai','test')`,
  );
  await h.db
    .update(tenants)
    .set({ limitOverrides: { maxAiRequestsPerMonth: 3 } })
    .where(eq(tenants.id, tenant.id));
  await controlSeoPlan(tenant.id, refused.planId, "resume");
  expect(await reserveSeoCall(tenant.id, refused)).not.toBeNull();
});

test("retry due date does not move the immutable scheduled daily count", async () => {
  const plan = await createSeoPlan(a, {
    name: "Retry schedule",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a, ["2026-01-01T22:30:00Z"]);
  const item = (await getSeoPlan(a, plan.id))!.items.rows[0];
  const claim = (await claimSeoItem(a, item.id))!;
  await updateSeoItem(a, item.id, claim.item.leaseToken!, {
    stage: "sync",
    dueAt: new Date("2026-01-05T22:30:00Z"),
  });
  let detail = (await getSeoPlan(a, plan.id))!;
  expect(new Date(detail.items.rows[0].dueAt).toISOString()).toBe(
    "2026-01-05T22:30:00.000Z",
  );
  expect(new Date(detail.items.rows[0].scheduledAt).toISOString()).toBe(
    "2026-01-01T22:30:00.000Z",
  );
  expect(detail.daily).toEqual([
    { date: "2026-01-02", scheduled: 1, completed: 0, failed: 0, remaining: 1 },
  ]);
  const retryClaim = (await claimSeoItem(a, item.id))!;
  await updateSeoItem(a, item.id, retryClaim.item.leaseToken!, {
    stage: "failed",
  });
  await controlSeoPlan(a, plan.id, "retry");
  detail = (await getSeoPlan(a, plan.id))!;
  expect(new Date(detail.items.rows[0].scheduledAt).toISOString()).toBe(
    "2026-01-01T22:30:00.000Z",
  );
  expect(detail.daily.find((day) => day.date === "2026-01-02")?.scheduled).toBe(
    1,
  );
});

test("draft edit versions scope, rejects stale and approved changes", async () => {
  const p = await createSeoPlan(a, {
    name: "Taslak düzenleme",
    config: config([product]),
  });
  const edited = await updateSeoDraftPlan(a, p.id, p.version, {
    name: "Güncel",
    config: {
      ...config([product]),
      prompt: { text: "Yeni talimat", version: 2 },
    },
  });
  expect(edited.version).toBe(p.version + 1);
  expect(edited.config.prompt.text).toBe("Yeni talimat");
  await expect(
    updateSeoDraftPlan(a, p.id, p.version, {
      name: "Eski",
      config: config([product]),
    }),
  ).rejects.toThrow();
  await expect(
    updateSeoDraftPlan(b, p.id, edited.version, {
      name: "Yabancı",
      config: config([other]),
    }),
  ).rejects.toThrow();
  await approveSeoPlan(
    a,
    p.id,
    edited.version,
    "00000000-0000-0000-0000-000000000001",
  );
  await expect(
    updateSeoDraftPlan(a, p.id, edited.version, {
      name: "Onaylı",
      config: config([product]),
    }),
  ).rejects.toThrow();
  await expect(deleteSeoPlan(a, p.id)).rejects.toThrow();
});
test("deleting a stopped plan hides it without removing billing records", async () => {
  const p = await createSeoPlan(a, {
    name: "Silinecek",
    config: config([product]),
  });
  await expect(deleteSeoPlan(b, p.id)).rejects.toThrow();
  await deleteSeoPlan(a, p.id);
  expect(await getSeoPlan(a, p.id)).toBeNull();
  expect((await listSeoPlans(a, { search: "Silinecek" })).total).toBe(0);
  await expect(
    approveSeoPlan(a, p.id, p.version, "00000000-0000-0000-0000-000000000001"),
  ).rejects.toThrow();
  expect(
    (await h.db.select().from(seoPlans).where(eq(seoPlans.id, p.id))).length,
  ).toBe(1);
});

test("deletion waits for active lease and preserves settled usage after cancellation", async () => {
  const p = await createSeoPlan(a, {
    name: "Kullanım koruma",
    config: config([product]),
  });
  await approveSeoPlan(a, p.id, 1, a);
  const item = (await getSeoPlan(a, p.id))!.items.rows[0];
  const claimed = (await claimSeoItem(a, item.id))!;
  const call = (await reserveSeoCall(a, {
    planId: p.id,
    itemId: item.id,
    leaseToken: claimed.item.leaseToken!,
    key: "delete-test",
    stage: "generation",
    reservedUsd: 0.1,
  }))!;
  await settleSeoCall(a, call.id, { status: "settled", actualUsd: 0.05 });
  await controlSeoPlan(a, p.id, "cancel");
  await expect(deleteSeoPlan(a, p.id)).rejects.toThrow("Devam eden");
  await updateSeoItem(a, item.id, claimed.item.leaseToken!, {});
  await deleteSeoPlan(a, p.id);
  expect(
    (await h.db.select().from(seoCalls).where(eq(seoCalls.id, call.id)))[0]
      .actualUsd,
  ).toBe("0.0500000000");
  await expect(controlSeoPlan(a, p.id, "resume")).rejects.toThrow();
});

test("progress uses persisted item due and completion dates, not plan updated time", async () => {
  const plan = await createSeoPlan(a, {
    name: "Timing",
    config: config([product]),
  });
  await approveSeoPlan(a, plan.id, 1, a);
  await withTenant(a, (tx) =>
    tx
      .update(seoItems)
      .set({ dueAt: new Date("2026-09-18T06:30:00Z") })
      .where(eq(seoItems.planId, plan.id)),
  );
  const pending = (await getSeoPlan(a, plan.id))!.progress;
  expect(new Date(pending.nextDueAt!).toISOString()).toBe(
    "2026-09-18T06:30:00.000Z",
  );
  expect(pending.finishedAt).toBeNull();
  await withTenant(a, async (tx) => {
    await tx
      .update(seoItems)
      .set({ stage: "completed", finishedAt: new Date("2026-09-19T12:34:00Z") })
      .where(eq(seoItems.planId, plan.id));
    await tx
      .update(seoPlans)
      .set({ status: "completed", updatedAt: new Date("2026-09-20T12:00:00Z") })
      .where(eq(seoPlans.id, plan.id));
  });
  const finished = (await listSeoPlans(a, { search: "Timing" })).rows[0]
    .progress!;
  expect(finished.nextDueAt).toBeNull();
  expect(new Date(finished.finishedAt!).toISOString()).toBe(
    "2026-09-19T12:34:00.000Z",
  );
});

test("supplier snapshot JSONB key order does not invalidate approval, real content changes do", async () => {
  const { card, source } = await withTenant(a, async (tx) => {
    const [supplier] = await tx
      .insert(suppliers)
      .values({ tenantId: a, name: "SEO source" })
      .returning();
    const [feed] = await tx
      .insert(supplierFeeds)
      .values({ tenantId: a, supplierId: supplier.id, name: "SEO feed" })
      .returning();
    const [source] = await tx
      .insert(feedProducts)
      .values({
        tenantId: a,
        feedId: feed.id,
        name: "Paper",
        shortDescription: "500 yaprak",
        metaTitle: "A4 Paper",
        customValues: { dimensions: "A4" },
      })
      .returning();
    const [card] = await tx
      .insert(masterStockCards)
      .values({ tenantId: a, name: "Paper", sourceFeedProductId: source.id })
      .returning();
    return { card, source };
  });
  const plan = await createSeoPlan(a, {
    name: "Supplier order",
    config: config([card.id]),
  });
  await expect(approveSeoPlan(a, plan.id, 1, a)).resolves.toMatchObject({
    status: "running",
  });
  const changed = await createSeoPlan(a, {
    name: "Supplier changed",
    config: config([card.id]),
  });
  await withTenant(a, (tx) =>
    tx
      .update(feedProducts)
      .set({ shortDescription: "250 yaprak" })
      .where(eq(feedProducts.id, source.id)),
  );
  await expect(approveSeoPlan(a, changed.id, 1, a)).rejects.toThrow(
    "kapsamı değişti",
  );
  expect((await getSeoPlan(a, changed.id))!.items.total).toBe(0);
});
