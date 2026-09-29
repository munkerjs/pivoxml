import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startTestDb, type TestDb } from "../test/helpers/pgContainer";
import * as s from "../src/schema";
import {
  executeAssistantQuery,
  validateAssistantQuery,
} from "../src/assistant-tools";

test("strict query contract rejects SQL, unknown keys, invalid IDs and unbounded input", () => {
  for (const input of [
    null,
    { tool: "sql" },
    { tool: "overview", rawSQL: "select 1" },
    { tool: "products", limit: 31 },
    { tool: "products", siteId: "oops" },
    { tool: "product_detail" },
    { tool: "products", search: "x".repeat(201) },
    { tool: "products", stockBelow: Infinity },
  ])
    expect(() => validateAssistantQuery(input)).toThrow();
  expect(
    validateAssistantQuery({
      tool: "products",
      search: "x' OR true --",
      limit: 2,
    }),
  ).toMatchObject({ tool: "products", limit: 2 });
});

describe("tenant-scoped read tools", () => {
  let h: TestDb,
    tenant: string,
    other: string,
    site: string,
    foreign: string,
    product: string,
    feed: string;
  beforeAll(async () => {
    h = await startTestDb();
    const ts = await h.db
      .insert(s.tenants)
      .values([
        { name: "Assistant", slug: "assistant" },
        { name: "Other", slug: "assistant-other" },
      ])
      .returning();
    tenant = ts[0].id;
    other = ts[1].id;
    const [ch] = await h.db
      .insert(s.channels)
      .values({
        tenantId: tenant,
        name: "Shop",
        consumerKey: "PRIVATE-KEY",
        settings: { webhookSecret: "PRIVATE-SECRET" },
      })
      .returning();
    site = ch.id;
    const [supplier] = await h.db
      .insert(s.suppliers)
      .values({ tenantId: tenant, name: "Supplier" })
      .returning();
    const [f] = await h.db
      .insert(s.supplierFeeds)
      .values({
        tenantId: tenant,
        supplierId: supplier.id,
        name: "Feed",
        xmlUrl: "https://PRIVATE-FEED",
        authPasswordEnc: "PRIVATE-PASSWORD",
      })
      .returning();
    feed = f.id;
    await h.db
      .insert(s.feedRuns)
      .values({
        tenantId: tenant,
        feedId: feed,
        status: "failed",
        errorMessage: "PRIVATE-ERROR",
      });
    const [rule] = await h.db
      .insert(s.pricingRules)
      .values({
        tenantId: tenant,
        name: "Rule",
        channelIds: [site],
        effectType: "percent",
        effectValue: "5",
      })
      .returning();
    await h.db
      .insert(s.pricingRuleConditions)
      .values({
        tenantId: tenant,
        ruleId: rule.id,
        field: "brand",
        operator: "eq",
        value: "Acme",
      });
    const cards = await h.db
      .insert(s.masterStockCards)
      .values([
        {
          tenantId: tenant,
          feedId: feed,
          name: "Alpha",
          brand: "Acme",
          category: "Shoes",
          stock: 2,
        },
        {
          tenantId: tenant,
          name: "Beta",
          brand: "Acme",
          category: "Shoes",
          stock: 4,
          longDescription: "Good",
        },
        { tenantId: other, name: "Foreign secret" },
      ])
      .returning();
    product = cards[0].id;
    foreign = cards[2].id;
    await h.db
      .insert(s.mscPublications)
      .values({
        tenantId: tenant,
        mscId: product,
        channelId: site,
        status: "published",
        pendingAt: new Date(),
        lastSyncedPrice: "15",
        lastSyncedStock: 1,
      });
    await h.db
      .insert(s.channelSyncLogs)
      .values({
        tenantId: tenant,
        mscId: product,
        channelId: site,
        action: "error",
        note: "consumer_secret=PRIVATE-SECRET https://user:pass@example.org/?token=PRIVATE-TOKEN",
      });
  });
  afterAll(async () => {
    if (h) await h.stop();
  });
  test("exact totals stay independent of limited samples and filters compose", async () => {
    const data = (
      await executeAssistantQuery(tenant, {
        tool: "products",
        brand: "Acme",
        limit: 1,
      })
    ).data as any;
    expect(data.total).toBe(2);
    expect(data.rows).toHaveLength(1);
    const filtered = (
      await executeAssistantQuery(tenant, {
        tool: "products",
        siteId: site,
        publicationStatus: "pending",
        stockBelow: 3,
        missingDescription: true,
        category: "Shoes",
      })
    ).data as any;
    expect(filtered.total).toBe(1);
    expect(filtered.rows[0].id).toBe(product);
    expect(
      (
        (
          await executeAssistantQuery(tenant, {
            tool: "products",
            search: "' OR true --",
          })
        ).data as any
      ).total,
    ).toBe(0);
  });
  test("unpublished is a product absence filter, independent from pending sync", async () => {
    const unpub = (
      await executeAssistantQuery(tenant, {
        tool: "products",
        publicationStatus: "unpublished",
      })
    ).data as any;
    expect(unpub.total).toBe(1);
    expect(unpub.rows[0].name).toBe("Beta");
    expect(
      (
        (
          await executeAssistantQuery(tenant, {
            tool: "products",
            publicationStatus: "unpublished",
            siteId: site,
          })
        ).data as any
      ).total,
    ).toBe(1);
    expect(
      (
        (
          await executeAssistantQuery(tenant, {
            tool: "products",
            publicationStatus: "unpublished",
            siteId: "00000000-0000-0000-0000-000000000000",
          })
        ).data as any
      ).total,
    ).toBe(2);
    expect(() =>
      validateAssistantQuery({
        tool: "sync_status",
        publicationStatus: "unpublished",
      }),
    ).toThrow();
  });
  test("fixed safe log categories preserve diagnosis without leaking payloads", async () => {
    await h.db
      .insert(s.channelSyncLogs)
      .values(
        [
          "Woo uygulamadı (fiyat gönderilen PRIVATE-PRICE; stok gönderilen PRIVATE-STOCK)",
          "Woo 2xx döndü ama yanıt ürün JSON'u değil PRIVATE-BODY",
          "request timeout PRIVATE-TOKEN",
        ].map((note) => ({
          tenantId: tenant,
          mscId: product,
          channelId: site,
          action: "error",
          note,
        })),
      );
    const result = await executeAssistantQuery(tenant, {
      tool: "product_detail",
      productId: product,
    });
    expect(JSON.stringify(result)).not.toContain("PRIVATE-");
    const notes = (result.data as any).recentLogs
      .map((x: any) => x.note)
      .join(" ");
    expect(notes).toContain("fiyat");
    expect(notes).toContain("stok");
    expect(notes).toContain("JSON");
    expect(notes).toContain("Zaman aşımı");
  });
  test("RLS isolates detail, lists and counts; secrets never leave projections", async () => {
    expect(
      ((await executeAssistantQuery(tenant, { tool: "products" })).data as any)
        .total,
    ).toBe(2);
    expect(
      (
        await executeAssistantQuery(tenant, {
          tool: "product_detail",
          productId: foreign,
        })
      ).data,
    ).toBeNull();
    expect(
      ((await executeAssistantQuery(other, { tool: "sites" })).data as any)
        .total,
    ).toBe(0);
    const detail = await executeAssistantQuery(tenant, {
      tool: "product_detail",
      productId: product,
    });
    expect(JSON.stringify(detail)).not.toContain("PRIVATE-");
    expect(
      JSON.stringify(await executeAssistantQuery(tenant, { tool: "sites" })),
    ).not.toContain("PRIVATE-");
    expect(detail.sources.some((x) => x.href === `/msc/${product}`)).toBe(true);
  });
  test("feed timings and scoped rule conditions are safe and exact", async () => {
    const feeds = await executeAssistantQuery(tenant, {
      tool: "feeds",
      feedId: feed,
    });
    expect((feeds.data as any).rows[0].last_run_status).toBe("failed");
    expect(JSON.stringify(feeds)).not.toContain("PRIVATE-");
    const rules = (
      await executeAssistantQuery(tenant, {
        tool: "pricing_rules",
        siteId: site,
      })
    ).data as any;
    expect(rules.total).toBe(1);
    expect(rules.rows[0].conditions[0].value).toBe("Acme");
    expect(
      (
        (
          await executeAssistantQuery(tenant, {
            tool: "products",
            feedId: feed,
          })
        ).data as any
      ).total,
    ).toBe(1);
  });
  test("every tool executes against the migrated schema", async () => {
    for (const tool of [
      "overview",
      "feeds",
      "sites",
      "pricing_rules",
      "sync_status",
    ] as const) {
      const result = await executeAssistantQuery(tenant, { tool });
      expect(result.tool).toBe(tool);
      expect(result.observedAt).toBeTruthy();
    }
  });
});
