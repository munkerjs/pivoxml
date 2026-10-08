import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  observed: vi.fn(),
  details: vi.fn(),
  logs: vi.fn(),
  snapshot: vi.fn(),
  stock: vi.fn(),
  rules: vi.fn(),
  woo: vi.fn(),
  clear: vi.fn(),
  synced: vi.fn(),
  list: vi.fn(),
  offer: vi.fn(),
}));
vi.mock("@velocity/db", () => ({
  getSyncMonitorTargets: async () => [],
  listMscIdsWithActiveBundle: async () => new Set<string>(),
  getMscBundle: async () => null,
  getExcelOfferForPublication: fake.offer,
  getMasterStockCard: async () => ({
    id: "msc",
    sku: "SKU",
    name: "Ürün",
    category: "",
    brand: "",
    listPrice: "100",
    fxRate: "1",
    marginValue: "0",
    marginType: "percent",
    vatRate: "0",
    stock: fake.stock(),
  }),
  getPublication: fake.snapshot,
  listPublicationsForMsc: fake.list,
  listActivePricingRules: fake.rules,
  getChannelCredentials: async () => ({
    type: "woocommerce",
    status: true,
    pricesTaxInclusive: false,
  }),
  getChannel: async () => ({ settings: {} }),
  clearPublicationPending: fake.clear,
  completePublicationSync: async (tid: string, id: string, pending: Date | null, price: number | null, stock: number | null, opts?: {keepPending?: boolean}) => {
    await fake.synced(tid, id, price, stock);
    if (!opts?.keepPending) await fake.clear(tid, id, pending);
  },
  insertSyncLogs: fake.logs,
  bumpPublicationSyncAttempt: async () => {},
}));
vi.mock("../syncMonitor/telemetry", () => ({ SyncObservation: class {
  async start() { return this; }
  async sending() {}
  record(...args: unknown[]) { fake.details(...args); }
  async settled(...args: unknown[]) { fake.observed(...args); }
  async finish() {}
} }));
vi.mock("../woo/client", () => ({
  wooRequest: fake.woo,
  vstRequest: async () => new Response(JSON.stringify({ excel_offers_v1: true })),
}));
vi.mock("../marketplace/registry", () => ({ isMarketplace: () => false }));
vi.mock("./askPrice", () => ({ requireAskPriceSupport: async () => {} }));
import { syncManyPublished, syncPublishedPricesFor } from "./publishCore";

const oldPending = new Date("2026-09-01T00:00:00.000Z");
const newPending = new Date("2026-09-01T00:00:01.000Z");
const publication = (
  lastSyncedPrice: string | null,
  pendingAt = oldPending
) => ({
  id: "pub",
  channelId: "site",
  mscId: "msc",
  wooProductId: 42,
  externalSku: null,
  status: "published",
  updateFields: ["price"],
  pendingFields: null,
  pendingAt,
  lastSyncedPrice,
  lastSyncedStock: 5,
  saleEnabled: false,
  salePercent: null,
  manualStock: 0,
});
const rules = (value: string) => [
  {
    id: "rule",
    name: "Ek kâr",
    channelIds: ["site"],
    conditionLogic: "and",
    effectType: "percent",
    effectValue: value,
    priority: 100,
    isActive: true,
    conditions: [{ field: "sku", operator: "eq", value: "SKU" }],
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  fake.offer.mockResolvedValue(null);
  fake.logs.mockResolvedValue(undefined);
  fake.stock.mockReturnValue(5);
  fake.clear.mockResolvedValue(undefined);
  fake.synced.mockResolvedValue(undefined);
  fake.woo.mockImplementation(async (_credentials, path, init) => {
    const body = JSON.parse(init.body);
    return new Response(
      JSON.stringify(
        path === "/products/batch"
          ? { update: body.update }
          : { id: 42, ...body }
      )
    );
  });
});

describe.each(["batch", "single"] as const)("%s pricing rule race", mode => {
  it.each(["100", null])(
    "uses newly committed rules before clearing their marker (previous price %s)",
    async lastSynced => {
      let applied = false;
      fake.rules.mockImplementation(async () => rules(applied ? "20" : "0"));
      const applyAndRead = () => {
        applied = true; // Kural ve pending aynı transaction ile snapshot okunmadan hemen önce değişti.
        return publication(lastSynced, newPending);
      };
      fake.list.mockImplementation(async () => [
        mode === "batch" ? applyAndRead() : publication(lastSynced),
      ]);
      fake.snapshot.mockImplementation(async () => applyAndRead());

      const result =
        mode === "batch"
          ? await syncManyPublished("tenant", ["msc"])
          : await syncPublishedPricesFor("tenant", "msc");

      expect(result.failed).toBe(0);
      expect(result.updated).toBe(1);
      expect(fake.synced).toHaveBeenCalledWith("tenant", "pub", 120, null);
      expect(fake.clear).toHaveBeenCalledWith("tenant", "pub", newPending);
      const sent = JSON.parse(fake.woo.mock.calls[0][2].body);
      expect(
        mode === "batch" ? sent.update[0].regular_price : sent.regular_price
      ).toBe("120.00");
    }
  );

  it("retains a newer marker when rules change during the remote write", async () => {
    let pending: Date | null = oldPending;
    fake.rules.mockResolvedValue(rules("0"));
    fake.list.mockResolvedValue([publication(null)]);
    fake.snapshot.mockResolvedValue(publication(null));
    fake.clear.mockImplementation(async (_tid, _id, expected: Date) => {
      if (pending?.getTime() === expected.getTime()) pending = null;
    });
    fake.woo.mockImplementation(async (_credentials, path, init) => {
      pending = newPending;
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify(
          path === "/products/batch"
            ? { update: body.update }
            : { id: 42, ...body }
        )
      );
    });
    if (mode === "batch") await syncManyPublished("tenant", ["msc"]);
    else await syncPublishedPricesFor("tenant", "msc");
    expect(pending).toBe(newPending);
  });
});

describe.each(["batch", "single", "fallback"] as const)("%s channel isolation", mode => {
  it("only writes and clears publications belonging to the requested site", async () => {
    const mine={...publication(null),pendingFields:mode==="fallback"?["askPriceWhenOutOfStock"]:null};
    const other={...publication(null),id:"other-pub",channelId:"other-site",wooProductId:84};
    fake.rules.mockResolvedValue(rules("20"));
    fake.list.mockResolvedValue([mine,other]);
    fake.snapshot.mockImplementation(async (_tid,_id,channel)=>channel==="site"?mine:other);
    const result= mode!=="single"
      ? await syncManyPublished("tenant",["msc"],"manual",undefined,"site")
      : await syncPublishedPricesFor("tenant","msc","manual","site");
    expect(result.updated).toBe(1);
    expect(result.failed).toBe(0);
    expect(fake.synced.mock.calls.map(c=>c[1])).toEqual(["pub"]);
    expect(fake.clear.mock.calls.map(c=>c[1])).toEqual(["pub"]);
    const writes=fake.woo.mock.calls.filter(c=>c[2]?.method!=="GET");
    expect(writes).toHaveLength(1);
    const body=JSON.parse(writes[0][2].body);
    expect(writes[0][1]==="/products/batch" ? body.update.map((p:any)=>p.id) : [Number(writes[0][1].split('/').pop())]).toEqual([42]);
  });
});


describe.each(["batch", "single"] as const)("%s stock snapshot race", mode => {
  it("reads stock after the publication marker so an intervening order cannot be lost", async () => {
    let stock = 20;
    fake.stock.mockImplementation(() => stock);
    fake.rules.mockResolvedValue([]);
    const read = () => {
      stock = 19;
      return { ...publication(null, newPending), updateFields: ["stock"], lastSyncedStock: 20 };
    };
    fake.list.mockImplementation(async () => [mode === "batch" ? read() : publication(null)]);
    fake.snapshot.mockImplementation(async () => read());
    if (mode === "batch") await syncManyPublished("tenant", ["msc"]);
    else await syncPublishedPricesFor("tenant", "msc");
    expect(fake.woo).toHaveBeenCalled();
    const body = JSON.parse(fake.woo.mock.calls[0][2].body);
    expect(mode === "batch" ? body.update[0].stock_quantity : body.stock_quantity).toBe(19);
  });
});


describe('monitoring send outcomes', () => {
  it('keeps batch before/after values for successful sends, including zero stock', async () => {
    fake.stock.mockReturnValue(0);
    fake.list.mockResolvedValue([{ ...publication("75"), updateFields: ["price", "stock"], lastSyncedStock: 9 }]);
    fake.rules.mockResolvedValue([]);
    await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({ state: "sent", previousPrice: 75, price: 100, previousStock: 9, stock: 0, sentFields: expect.arrayContaining(["price", "stock"]) })]);
  });
  it('captures fresh per-product history rather than an older publication snapshot', async () => {
    fake.list.mockResolvedValue([publication("40")]);
    fake.snapshot.mockResolvedValue(publication("60"));
    fake.rules.mockResolvedValue([]);
    await syncPublishedPricesFor("tenant", "msc", "manual", "site");
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({ state: "sent", previousPrice: 60, price: 100, stock: null })]);
  });
  it('records unchanged products without claiming a price was sent', async () => {
    fake.list.mockResolvedValue([publication("100")]);
    fake.rules.mockResolvedValue([]);
    await syncManyPublished("tenant", ["msc"]);
    expect(fake.woo).not.toHaveBeenCalled();
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"skipped",note:expect.stringContaining("aynı")})]);
    expect(fake.details.mock.calls[0][1][0].price).toBeUndefined();
  });
  it('records a missing batch result as an error for that product', async () => {
    fake.list.mockResolvedValue([publication(null)]);fake.rules.mockResolvedValue([]);
    fake.woo.mockResolvedValue(new Response(JSON.stringify({update:[]})));
    await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"error",note:expect.stringContaining("yanıtında ürün yok")})]);
  });
  it('records rejected batch attempts with their attempted values', async () => {
    fake.list.mockResolvedValue([publication(null)]);fake.rules.mockResolvedValue([]);
    fake.woo.mockResolvedValue(new Response("Unavailable",{status:503}));
    await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"error",previousPrice:null,previousStock:5,price:100,stock:null,note:"Woo 503: Unavailable"})]);
  });
  it('records forced unchanged successful requests for last-send history', async () => {
    fake.list.mockResolvedValue([publication("100")]);
    fake.rules.mockResolvedValue([]);
    await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"sent",price:100})]);
    expect(fake.logs.mock.calls.flatMap(c => c[1])).toEqual(expect.arrayContaining([expect.objectContaining({action:"price-stock",mscId:"msc"})]));
  });
  it('records a fallback read failure without changing existing error propagation', async () => {
    fake.list.mockResolvedValue([{...publication(null), pendingFields:["askPriceWhenOutOfStock"]}]);
    fake.rules.mockResolvedValue([]);
    fake.snapshot.mockRejectedValue(new Error("read failed"));
    const result = await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(result.failed).toBe(1);
    expect(fake.observed).toHaveBeenCalledWith("site",1,0,1);
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"error",note:"read failed"})]);
    expect(fake.woo).not.toHaveBeenCalled();
  });
  it('reports accepted but unapplied batch values as an observation failure', async () => {
    fake.list.mockResolvedValue([publication(null)]);
    fake.rules.mockResolvedValue([]);
    fake.woo.mockResolvedValue(new Response(JSON.stringify({update:[{id:42,regular_price:"50"}]})));
    await syncManyPublished("tenant", ["msc"], "manual", undefined, "site");
    expect(fake.observed).toHaveBeenCalledWith("site",1,1,1);
    expect(fake.details).toHaveBeenCalledWith("site", [expect.objectContaining({id:"msc",state:"error",price:100,note:expect.stringContaining("Woo uygulamadı")})]);
    expect(fake.logs.mock.calls.flatMap(c=>c[1]).some(l=>l.action==='price-stock')).toBe(false);
  });
});


describe.each(["batch", "single"] as const)("%s Excel offer safety", mode => {
  it("forces managed price and zero stock even when publication field selection disables both", async () => {
    fake.list.mockResolvedValue([{ ...publication(null), updateFields: ["name"] }]);
    fake.snapshot.mockResolvedValue({ ...publication(null), updateFields: ["name"] });
    fake.rules.mockResolvedValue([]);
    fake.offer.mockResolvedValue({ id: "offer", revision: "import", revisionAt: 1, state: "confirmation", remainingStock: 20, remainingQuota: 8,
      safetyStock: 2, expiresAt: new Date(Date.now() + 60_000), cost: "50", costIncludesVat: false, vatRate: 20, minOrderQuantity: 1,
      pricing: { fxRate: 1, discounts: [], supplierMargin: 0, marginValue: 20, marginType: "percent", extraShipping: 0 } });
    const result = mode === "batch" ? await syncManyPublished("tenant", ["msc"]) : await syncPublishedPricesFor("tenant", "msc");
    expect(result.failed).toBe(0);
    const body = JSON.parse(fake.woo.mock.calls[0][2].body);
    expect(fake.woo.mock.calls[0][1]).toBe("/products/42");
    expect(body.stock_quantity).toBe(0);
    expect(body.regular_price).toBe("60.00");
    expect(body.meta_data).toContainEqual({ key: "_vst_excel_stop", value: "yes" });
    expect(fake.synced).toHaveBeenCalledWith("tenant", "pub", 60, 0);
  });
});
