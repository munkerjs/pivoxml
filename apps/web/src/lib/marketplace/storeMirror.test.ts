import { describe, expect, it } from "vitest";
import { mapHbListing, mapTrendyolContent } from "./storeMirror";

const content = (v: Record<string, unknown>) => ({
  contentId: 1222804829, title: "Zımba Teli", brand: { name: "KRAF" }, category: { name: "Zımba" },
  images: [{ url: "https://cdn/x.jpg" }], lastModifiedDate: 1793484363452,
  variants: [{ barcode: "5201640032160", stockCode: "235kr", commission: 19, vatRate: 20, productUrl: "https://ty/p-1",
    stock: { quantity: 4 }, price: { salePrice: 50, listPrice: 60 }, onSale: true, archived: false, locked: false, blacklisted: false, ...v }],
});

describe("Trendyol ayna eşlemesi", () => {
  it("satıştaki varyant", () => {
    const [r] = mapTrendyolContent(content({}));
    expect(r).toMatchObject({ barcode: "5201640032160", title: "Zımba Teli", brand: "KRAF", category: "Zımba", image: "https://cdn/x.jpg",
      salePrice: 50, listPrice: 60, quantity: 4, commission: 19, vatRate: 20, status: "on_sale", contentId: "1222804829", stockCode: "235kr" });
  });
  it("durum önceliği: kara liste > arşiv > kilit > stok", () => {
    expect(mapTrendyolContent(content({ blacklisted: true, archived: true, blacklistReason: "FARKLI_URUN" }))[0]).toMatchObject({ status: "blacklisted", statusReason: "FARKLI_URUN" });
    expect(mapTrendyolContent(content({ archived: true, locked: true }))[0].status).toBe("archived");
    expect(mapTrendyolContent(content({ locked: true }))[0].status).toBe("locked");
    expect(mapTrendyolContent(content({ stock: { quantity: 0 } }))[0].status).toBe("out_of_stock");
    expect(mapTrendyolContent(content({ onSale: false }))[0].status).toBe("off_sale");
  });
  it("onaysız: ret nedeni varsa reddedildi, yoksa onay bekliyor; barkodsuz atılır", () => {
    expect(mapTrendyolContent({ ...content({}), rejectReasonDetails: [{ rejectReason: "Görsel uygun değil" }] }, true)[0]).toMatchObject({ status: "rejected", statusReason: "Görsel uygun değil" });
    expect(mapTrendyolContent(content({}), true)[0].status).toBe("pending");
    expect(mapTrendyolContent(content({ barcode: "" }))).toHaveLength(0);
  });
});

describe("Hepsiburada ayna eşlemesi", () => {
  const l = { hepsiburadaSku: "HBV1", merchantSku: "M1", productName: "Kalem", price: 10, availableStock: 3, isSalable: true, isLocked: false, isSuspended: false, lockReasons: [] };
  it("durumlar", () => {
    expect(mapHbListing(l)).toMatchObject({ barcode: "M1", status: "on_sale", salePrice: 10, quantity: 3 });
    expect(mapHbListing({ ...l, availableStock: 0 }).status).toBe("out_of_stock");
    expect(mapHbListing({ ...l, isLocked: true, lockReasons: ["MinLock"] })).toMatchObject({ status: "locked", statusReason: "MinLock" });
    expect(mapHbListing({ ...l, isSalable: false }).status).toBe("off_sale");
  });
});
