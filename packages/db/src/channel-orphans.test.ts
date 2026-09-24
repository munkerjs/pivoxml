import { describe, expect, it, vi } from "vitest";
vi.mock("./msc", () => ({ bulkCreateMscFromProducts: vi.fn() }));
import { assertOrphanIdentity, recommendOrphanCandidate, type OrphanCandidate } from "./channel-orphans";
const candidate = (id: string, exactName: boolean): OrphanCandidate => ({ feedProductId: id, mscId: null, name: "Ürün", sku: "123", supplierName: "Tedarikçi", feedName: "XML", exactName });
describe("yetim site ürünü güvenli seçimi", () => {
  it("tek SKU adayı farklı isimliyse kendiliğinden önermez", () => expect(recommendOrphanCandidate([candidate("a", false)], "auto", null)).toBeNull());
  it("aynı isimli iki tedarikçiyi otomatik seçmez", () => expect(recommendOrphanCandidate([candidate("a", true), candidate("b", true)], "auto", null)).toBeNull());
  it("yalnız tek tam isim eşleşmesini önerir", () => expect(recommendOrphanCandidate([candidate("a", true), candidate("b", false)], "auto", null)).toBe("a"));
  it("doğrulanmış kullanıcı seçimini korur", () => expect(recommendOrphanCandidate([candidate("a", true), candidate("b", false)], "confirmed", "b")).toBe("b"));
  it("silinmiş kullanıcı seçimine geri düşmez", () => expect(recommendOrphanCandidate([candidate("a", true)], "confirmed", "gone")).toBeNull());
  it.each([{ id: 43, sku: "123", name: "Ürün" }, { id: 42, sku: "124", name: "Ürün" }, { id: 42, sku: "123", name: "Başka" }])("canlı kimlik değiştiğinde reddeder", live => expect(() => assertOrphanIdentity({ wooId: 42, sku: "123", name: "Ürün" }, live)).toThrow());
  it("canlı kimliği birebir doğrular", () => expect(() => assertOrphanIdentity({ wooId: 42, sku: "123", name: "Ürün" }, { id: 42, sku: "123", name: "Ürün" })).not.toThrow());
});

import { beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { withTenant } from "./client";
import { bindOrphanSiteProduct, deleteOrphanSiteProduct, listOrphanSiteProducts } from "./channel-orphans";
vi.mock("./client", () => ({ withTenant: vi.fn() }));
const execute = vi.fn();
const dialect = new PgDialect();
const queries: string[] = [];
const snapshot = { id: "row", woo_id: 42, woo_name: "Ürün", sku: "123", woo_price: "15", woo_stock: 2, match_status: "auto", chosen_feed_product_id: null, adopted_msc_id: "stale" };
const source = { id: "feed-product", match_value: "123", sku: "123", name: "Ürün", msc_id: "msc", supplier_name: "Tedarikçi", feed_name: "XML" };
beforeEach(() => {
  queries.length = 0; execute.mockReset();
  vi.mocked(withTenant).mockImplementation(async (_tenant, fn) => fn({ execute } as never));
});
function queueResults(results: unknown[][]) {
  execute.mockImplementation(async query => {
    queries.push(dialect.sqlToQuery(query).sql);
    if (!results.length) throw new Error("Beklenmeyen yazma");
    return results.shift();
  });
}
describe("yetim ürün işlem sınırları", () => {
  it("eski adopted_msc_id değerini filtrelemez, yayın bağını esas alır", async () => {
    queueResults([[snapshot], [source]]);
    const found = await listOrphanSiteProducts("tenant", "channel");
    expect(found[0].recommendedFeedProductId).toBe("feed-product");
    expect(queries[0]).toContain("not exists");
    expect(queries[0]).not.toContain("adopted_msc_id");
    expect(queries[1]).toContain("p.removed_at is null");
    expect(queries[1]).toContain("m.deleted_at is null");
  });
  it("kartın mevcut başka Woo bağını değiştirmeden reddeder", async () => {
    queueResults([[snapshot], [source], [{ id: "channel" }], [], [{ id: "row" }], [snapshot], [source], [{ id: "feed-product" }], [{ id: "msc" }], [{ id: "publication", woo_product_id: 99 }]]);
    await expect(bindOrphanSiteProduct("tenant", "channel", "row", "feed-product", { id: 42, sku: "123", name: "Ürün", price: "15", stock: 2 })).rejects.toThrow("başka bir ürüne bağlı");
    expect(queries.some(q => /^(update|insert)/.test(q.trim()))).toBe(false);
  });
  it("kilit altında bağlantılı bulunan ürün için Woo silmeyi çağırmaz", async () => {
    queueResults([[{ id: "channel" }], [], [{ id: "row" }], []]);
    const remove = vi.fn();
    await expect(deleteOrphanSiteProduct("tenant", "channel", "row", remove)).rejects.toThrow("bağlantısız değil");
    expect(remove).not.toHaveBeenCalled();
  });
  it("Woo silme doğrulaması başarısızsa tarama ve kayıt değişmez", async () => {
    queueResults([[{ id: "channel" }], [], [{ id: "row" }], [snapshot], [source]]);
    await expect(deleteOrphanSiteProduct("tenant", "channel", "row", async () => { throw new Error("Woo doğrulanamadı"); })).rejects.toThrow("Woo doğrulanamadı");
    expect(queries.some(q => /^(delete|insert)/.test(q.trim()))).toBe(false);
  });
});

 it("mevcut yayını fiyat/stok senkronuna açar ve eski içerik kuyruğunu temizler", async () => {
    queueResults([[snapshot], [source], [{ id: "channel" }], [], [{ id: "row" }], [snapshot], [source], [{ id: "feed-product" }], [{ id: "msc" }], [{ id: "publication", woo_product_id: null }], [], [], [], [], []]);
    await expect(bindOrphanSiteProduct("tenant", "channel", "row", "feed-product", { id: 42, sku: "123", name: "Ürün", price: "15", stock: 2 })).resolves.toEqual({ mscId: "msc", created: false });
    const update = queries.find(q => q.startsWith("update msc_publications"));
    expect(update).toContain('update_fields = \'["price","stock"]\'::jsonb');
    expect(update).toContain("pending_fields = null");
    expect(update).toContain("pending_at = now()");
  });
