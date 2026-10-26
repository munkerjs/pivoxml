import { describe, expect, it } from "vitest";
import { buildWatchDigests } from "./digest";

const T = "t1";
describe("buildWatchDigests", () => {
  it("tenant + tür başına tek bildirim, kart tekilleşir, siteler birleşir", () => {
    const d = buildWatchDigests([
      { tenantId: T, kind: "unpublished", mscId: "a", name: "Toner A", channel: "Aksel" },
      { tenantId: T, kind: "unpublished", mscId: "a", name: "Toner A", channel: "Printpen" },
      { tenantId: T, kind: "back_in_stock", mscId: "b", name: "Kalem" },
    ]);
    expect(d).toHaveLength(2);
    expect(d[0].kind).toBe("unpublished");
    expect(d[0].title).toBe("1 ürün sitede yayından kaldırıldı");
    expect(d[0].body).toBe("• Toner A (Aksel, Printpen)");
    expect(d[0].link).toBe("/msc/a");
    expect(d[1].level).toBe("success");
  });

  it("8'den fazla ürün kısaltılır, liste bağlantısı verilir", () => {
    const ev = Array.from({ length: 11 }, (_, i) => ({ tenantId: T, kind: "out_of_stock" as const, mscId: `m${i}`, name: `Ürün ${i}` }));
    const [d] = buildWatchDigests(ev);
    expect(d.title).toBe("11 satıştaki ürünün stoğu tükendi");
    expect(d.body.split("\n")).toHaveLength(9);
    expect(d.body).toContain("… ve 3 ürün daha");
    expect(d.link).toBe("/msc/sold");
  });
});
