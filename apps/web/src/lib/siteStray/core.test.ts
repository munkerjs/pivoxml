import { describe, expect, it } from "vitest";
import { buildStrayDigest, isSellable, isStrayCheckDue, isZeroApplied } from "./core";

describe("isStrayCheckDue", () => {
  it("saat 7'den önce çalışmaz, bugün çalıştıysa tekrar çalışmaz", () => {
    expect(isStrayCheckDue(null, "2026-12-03", 6)).toBe(false);
    expect(isStrayCheckDue(null, "2026-12-03", 7)).toBe(true);
    expect(isStrayCheckDue("2026-12-02", "2026-12-03", 15)).toBe(true);
    expect(isStrayCheckDue("2026-12-03", "2026-12-03", 15)).toBe(false);
  });
});

describe("isSellable / isZeroApplied", () => {
  it("yayında + stokta = satılabilir; stok 0 yazıldıysa uygulandı", () => {
    const open = { status: "publish", manage_stock: true, stock_quantity: 7, stock_status: "instock" };
    expect(isSellable(open)).toBe(true);
    expect(isZeroApplied(open)).toBe(false);
    const closed = { status: "publish", manage_stock: true, stock_quantity: 0, stock_status: "outofstock" };
    expect(isSellable(closed)).toBe(false);
    expect(isZeroApplied(closed)).toBe(true);
  });
  it("ön sipariş (onbackorder) da satılabilir sayılır", () => {
    expect(isSellable({ status: "publish", stock_status: "onbackorder", manage_stock: true, stock_quantity: 0 })).toBe(true);
  });
  it("2xx ama stok değişmemiş = uygulanmadı", () => {
    expect(isZeroApplied({ status: "publish", manage_stock: true, stock_quantity: 5, stock_status: "outofstock" })).toBe(false);
  });
  it("taslak/özel ürün satılamaz, dokunmaya gerek yok", () => {
    expect(isSellable({ status: "draft", stock_status: "instock" })).toBe(false);
    expect(isZeroApplied({ status: "private", stock_status: "instock" })).toBe(true);
  });
});

describe("buildStrayDigest", () => {
  const base = { channelId: "c1", channelName: "Lider", zeroed: [], linkedClosed: [], failed: [], unlinked: [] };
  it("bulgu yoksa bildirim yok", () => {
    expect(buildStrayDigest(base)).toBeNull();
  });
  it("kapatılan + bağsız ürünler tek bildirimde, bağsız varsa uyarı ve Bağlantısız Ürünler bağlantısı", () => {
    const d = buildStrayDigest({
      ...base,
      zeroed: [{ name: "El Feneri", sku: "800.20", wooId: 19981 }],
      linkedClosed: [{ name: "Klavye Set", sku: "900.40", wooId: 28395 }],
      unlinked: [{ name: "Pil", sku: "420.10", wooId: 28392, hint: "aynı stok kodlu kart var" }],
    })!;
    expect(d.title).toBe("Lider: 2 açık kalmış ürün kapatıldı, 1 ürün kontrol bekliyor");
    expect(d.level).toBe("warning");
    expect(d.link).toBe("/channels/c1?tab=orphans");
    expect(d.body).toContain("• El Feneri [800.20] — site no 19981");
    expect(d.body).toContain("(aynı stok kodlu kart var)");
  });
  it("hata varsa seviye error; 10'dan fazla satır kısaltılır", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `Ü${i}`, sku: null, wooId: i }));
    const d = buildStrayDigest({ ...base, failed: many })!;
    expect(d.level).toBe("error");
    expect(d.body).toContain("… ve 2 ürün daha");
    expect(d.link).toBe("/channels/c1?tab=sync");
  });
});
