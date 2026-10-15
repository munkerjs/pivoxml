import { beforeEach, describe, expect, it, vi } from "vitest";

// Adet artışı / ağırlık değişikliği (toplu ya da geçici): fiyat-stok aynı olsa bile siteye gitmeli;
// adet artışı 1'e indirildiyse "_vst_min_qty: 1" yazılmalı (yoksa sitede eski 10 kalır).
const fake = vi.hoisted(() => ({ woo: vi.fn(), list: vi.fn(), msc: vi.fn(), clear: vi.fn() }));
vi.mock("@velocity/db", () => ({
  getSyncMonitorTargets: async () => [],
  listMscIdsWithActiveBundle: async () => new Set<string>(),
  getMscBundle: async () => null,
  getExcelOfferForPublication: async () => null,
  getMasterStockCard: async () => fake.msc(),
  getPublication: async () => fake.list()[0],
  listPublicationsForMsc: async () => fake.list(),
  listActivePricingRules: async () => [],
  getChannelCredentials: async () => ({ type: "woocommerce", status: true, pricesTaxInclusive: false }),
  getChannel: async () => ({ settings: {} }),
  clearPublicationPending: fake.clear,
  completePublicationSync: async () => {},
  insertSyncLogs: async () => {},
  bumpPublicationSyncAttempt: async () => {},
}));
vi.mock("../syncMonitor/telemetry", () => ({ SyncObservation: class {
  async start() { return this; } async sending() {} record() {} async settled() {} async finish() {}
} }));
vi.mock("../woo/client", () => ({ wooRequest: fake.woo, vstRequest: async () => new Response("{}") }));
vi.mock("../marketplace/registry", () => ({ isMarketplace: () => false }));
vi.mock("./askPrice", () => ({ requireAskPriceSupport: async () => {} }));
vi.mock("../siteFeeds/notify", () => ({ notePriceStock: async () => {}, noteProductsChanged: async () => {} }));
import { syncManyPublished } from "./publishCore";

const msc = (o: Record<string, unknown> = {}) => ({ id: "msc", sku: "SKU", name: "Ürün", category: "", brand: "", listPrice: "100", fxRate: "1", marginValue: "0", marginType: "percent", vatRate: "0", stock: 5, orderIncrement: 1, weight: "1", ...o });
const pub = (pendingFields: string[] | null, updateFields: string[] | null = ["price"]) => ({ id: "pub", channelId: "site", mscId: "msc", wooProductId: 42, externalSku: null, status: "published", updateFields,
  pendingFields, pendingAt: new Date("2026-10-15T00:00:00Z"), lastSyncedPrice: "100", lastSyncedStock: 5, saleEnabled: false, salePercent: null, manualStock: 0 });
const sentBatch = () => {
  const call = fake.woo.mock.calls.find((c) => c[1] === "/products/batch");
  return call ? (JSON.parse(call[2].body).update[0] as Record<string, unknown>) : null;
};

beforeEach(() => {
  vi.resetAllMocks();
  fake.clear.mockResolvedValue(undefined);
  fake.woo.mockImplementation(async (_c, path, init) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify(path === "/products/batch" ? { update: body.update } : { id: 42, ...body }));
  });
});

describe("adet artışı / ağırlık bekleyen alanları (batch)", () => {
  it("fiyat aynı + adet artışı bekliyor → batch'te _vst_min_qty=1 gönderilir", async () => {
    fake.msc.mockReturnValue(msc({ orderIncrement: 1 }));
    fake.list.mockReturnValue([pub(["orderIncrement"])]);
    await syncManyPublished("tenant", ["msc"]);
    const b = sentBatch();
    expect(b).not.toBeNull();
    expect(b!.meta_data).toEqual(expect.arrayContaining([{ key: "_vst_min_qty", value: 1 }]));
  });
  it("yalnız ağırlık bekliyor → per-ürün yola düşmeden batch'te weight gönderilir", async () => {
    fake.msc.mockReturnValue(msc({ weight: "2.5" }));
    fake.list.mockReturnValue([pub(["weight"], ["price", "weight"])]);
    await syncManyPublished("tenant", ["msc"]);
    expect(sentBatch()).toMatchObject({ id: 42, weight: "2.5" });
    expect(fake.woo.mock.calls.some((c) => c[1] === "/products/42")).toBe(false);
  });
  it("yayının 'Güncellenecek Alanlar'ında ağırlık yoksa ağırlık gönderilmez (mevcut sözleşme)", async () => {
    fake.msc.mockReturnValue(msc({ weight: "2.5" }));
    fake.list.mockReturnValue([pub(["weight"], ["price"])]);
    await syncManyPublished("tenant", ["msc"]);
    expect(sentBatch()).toBeNull();
  });
  it("bekleyen alan yok + fiyat aynı → gönderilmez (dedup korunur), adet 1 meta yazılmaz", async () => {
    fake.msc.mockReturnValue(msc({ orderIncrement: 1 }));
    fake.list.mockReturnValue([pub(null)]);
    await syncManyPublished("tenant", ["msc"]);
    expect(sentBatch()).toBeNull();
  });
});
