import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ stock: 20, upsert: vi.fn(), pub: vi.fn(), woo: vi.fn(), complete: vi.fn(), bump: vi.fn() }));
vi.mock("@velocity/db", () => ({
  getExcelOfferForPublication: async () => null,
  getMscColorRow: async () => null,
  findVariantParentForMsc: async () => null,
  getChannelCredentials: async () => ({ type: "woocommerce", status: true }),
  getChannel: async () => ({ settings: {} }),
  getMasterStockCard: async () => ({ id: "msc", name: "Ürün", stock: fake.stock, listPrice: "100" }),
  upsertPublication: fake.upsert,
  getPublication: fake.pub,
  listActivePricingRules: async () => [],
  listCustomFields: async () => [],
  setPublicationResult: async () => {},
  completePublicationSync: fake.complete,
  bumpPublicationSyncAttempt: fake.bump,
  insertSyncLogs: async () => {},
}));
vi.mock("../woo/client", () => ({ wooRequest: fake.woo }));
vi.mock("../marketplace/registry", () => ({ isMarketplace: () => false }));
vi.mock("./publishCore", () => ({
  toPrRules: () => [], channelExVatPrice: () => 100,
  channelStock: (msc: { stock: number }, extra: number) => msc.stock + extra,
  fieldGate: (fields: string[]) => (field: string) => fields.includes(field),
  saleFields: () => ({ sale_price: "" }), makerBrand: () => "", wooBrandTermId: async () => null, cardGtin: () => "",
}));
import { publishMscToChannel } from "./publishOne";
import type { PublishSettings } from "./publishTypes";
const pendingAt = new Date("2026-09-01T00:00:01Z");
const settings = { updateFields: ["stock"] } as PublishSettings;
beforeEach(() => {
  vi.resetAllMocks(); fake.stock = 20;
  fake.upsert.mockResolvedValue({ id: "pub" });
  fake.pub.mockImplementation(async () => { fake.stock = 19; return { id: "pub", wooProductId: 42, manualStock: 0, pendingAt, pendingFields: ["name"] }; });
  fake.woo.mockImplementation(async (_credentials, _path, init) => new Response(JSON.stringify({ id: 42, ...JSON.parse(init.body) })));
});
describe("republish stock races", () => {
  it("returns stale manual-stock errors without a remote write", async () => {
    fake.stock = 17;
    fake.upsert.mockRejectedValue(new Error("Manuel stok bu sırada değişti. Sayfayı yenileyip tekrar deneyin."));
    const result = await publishMscToChannel("tenant", "msc", "site", { ...settings, manualStock: 30, expectedManualStock: 20 });
    expect(result).toEqual({ ok: false, error: "Manuel stok bu sırada değişti. Sayfayı yenileyip tekrar deneyin." });
    expect(fake.woo).not.toHaveBeenCalled();
  });
  it("reads fresh stock after the publication marker and preserves content retries", async () => {
    const result = await publishMscToChannel("tenant", "msc", "site", settings);
    expect(result.ok).toBe(true);
    expect(JSON.parse(fake.woo.mock.calls[0][2].body).stock_quantity).toBe(19);
    expect(fake.complete).toHaveBeenCalledWith("tenant", "pub", pendingAt, null, 19, { keepPending: true });
  });
  it.each([20, null, undefined])("requeues unverified stock (%s) without acknowledging the old quantity", async stock_quantity => {
    fake.woo.mockResolvedValue(new Response(JSON.stringify({ id: 42, stock_quantity })));
    const result = await publishMscToChannel("tenant", "msc", "site", settings);
    expect(result.ok).toBe(false);
    expect(fake.complete).toHaveBeenCalledWith("tenant", "pub", null, null, 19, { keepPending: true });
    expect(fake.bump).toHaveBeenCalledWith("tenant", "pub", { ensurePending: true });
  });
  it("does not claim a stock write when only content was sent", async () => {
    await publishMscToChannel("tenant", "msc", "site", { updateFields: ["name"] } as PublishSettings);
    expect(fake.complete).not.toHaveBeenCalled();
  });
});
