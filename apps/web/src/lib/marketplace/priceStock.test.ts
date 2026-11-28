// Pazaryeri fiyat/stok gönderimi + sonuç kontrolü (Trendyol / Hepsiburada) — fetch taklitli.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelCredentials } from "@velocity/db";
import { getMarketplaceAdapter } from "./registry";

const creds = (type: "trendyol" | "hepsiburada"): ChannelCredentials => ({
  type, purpose: "store", authMethod: "rest_api", storeUrl: "", pricesTaxInclusive: true, smartMatchField: "sku",
  consumerKey: "k", consumerSecret: "s", username: null, appPassword: null,
  sellerId: type === "trendyol" ? "135132" : "11111111-2222-3333-4444-555555555555", testMode: false, status: true,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("Trendyol fiyat/stok", () => {
  it("doğru uç, 0 fiyat gönderilmez, 1000'lik parçalar", async () => {
    const calls: { url: string; body: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return json({ batchRequestId: `b${calls.length}` }); }));
    const items = Array.from({ length: 1001 }, (_, i) => ({ barcode: `B${i}`, quantity: 5, salePrice: i === 0 ? 0 : 10, listPrice: 10 }));
    const r = await getMarketplaceAdapter("trendyol").updatePriceStock(creds("trendyol"), items);
    expect(r).toEqual({ ok: true, batchId: "b1|b2" });
    expect(calls[0].url).toBe("https://apigw.trendyol.com/integration/inventory/sellers/135132/products/price-and-inventory");
    expect(calls[0].body.items).toHaveLength(1000);
    expect(calls[0].body.items[0]).toEqual({ barcode: "B0", quantity: 5 }); // fiyat 0 → yalnız stok
    expect(calls[0].body.items[1]).toEqual({ barcode: "B1", quantity: 5, salePrice: 10, listPrice: 10 });
  }, 10000);
  it("15 dakika tekrar hatası başarı sayılır; diğer hata döner", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ errors: [{ message: "15 dakika boyunca aynı isteği tekrarlı olarak atamazsınız!" }] }, 400)));
    expect(await getMarketplaceAdapter("trendyol").updatePriceStock(creds("trendyol"), [{ barcode: "X", quantity: 1 }])).toEqual({ ok: true, batchId: undefined });
    vi.stubGlobal("fetch", vi.fn(async () => json({ errors: [{ message: "Geçersiz barkod" }] }, 400)));
    expect((await getMarketplaceAdapter("trendyol").updatePriceStock(creds("trendyol"), [{ barcode: "X", quantity: 1 }])).ok).toBe(false);
  });
  it("batch sonucu barkoda göre okunur", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ items: [
      { requestItem: { barcode: "A" }, status: "SUCCESS", failureReasons: [] },
      { requestItem: { barcode: "B" }, status: "FAILED", failureReasons: ["Ürün arşivde"] },
    ] })));
    const a = getMarketplaceAdapter("trendyol");
    expect(await a.getBatchStatus(creds("trendyol"), "x", { barcode: "A" })).toMatchObject({ status: "done", failed: 0 });
    expect(await a.getBatchStatus(creds("trendyol"), "x", { barcode: "B" })).toMatchObject({ status: "failed", failed: 1, errors: ["Ürün arşivde"] });
    expect(await a.getBatchStatus(creds("trendyol"), "x", { barcode: "C" })).toMatchObject({ status: "pending" });
    vi.stubGlobal("fetch", vi.fn(async () => json({ status: "IN_PROGRESS", items: [] })));
    expect((await a.getBatchStatus(creds("trendyol"), "x")).status).toBe("pending");
  });
});

describe("Hepsiburada fiyat/stok", () => {
  it("fiyat+stok yükleme id'leri birleşik döner, 0 fiyat gönderilmez", async () => {
    const calls: { url: string; body: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return json({ id: url.includes("price") ? "P1" : "S1" }); }));
    const r = await getMarketplaceAdapter("hepsiburada").updatePriceStock(creds("hepsiburada"), [{ barcode: "M1", quantity: 3, salePrice: 118.97 }, { barcode: "M2", quantity: 0, salePrice: 0 }]);
    expect(r).toEqual({ ok: true, batchId: "hbl:p=P1;s=S1" });
    expect(calls[0].body).toEqual([{ merchantSku: "M1", price: "118,97" }]);
    expect(calls[1].body).toEqual([{ merchantSku: "M1", availableStock: 3 }, { merchantSku: "M2", availableStock: 0 }]);
  });
  it("yükleme sonucu: Ready=bekliyor, Done+hata=başarısız (yalnız o ürün)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("price-uploads")
      ? json({ status: "Done", errors: [{ merchantSku: "M2", errors: ["ListingNotFound"] }] })
      : json({ status: "Done", errors: null })));
    const a = getMarketplaceAdapter("hepsiburada");
    expect(await a.getBatchStatus(creds("hepsiburada"), "hbl:p=P1;s=S1", { barcode: "M1" })).toMatchObject({ status: "done", failed: 0 });
    expect(await a.getBatchStatus(creds("hepsiburada"), "hbl:p=P1;s=S1", { barcode: "M2" })).toMatchObject({ status: "failed", failed: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => json({ status: "Ready", errors: null })));
    expect((await a.getBatchStatus(creds("hepsiburada"), "hbl:p=P1", { barcode: "M1" })).status).toBe("pending");
  });
});
