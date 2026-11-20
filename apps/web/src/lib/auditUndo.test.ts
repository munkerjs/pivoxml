import { describe, expect, it } from "vitest";
import type { MscRow } from "@velocity/db";
import { planMscUndo, planManualStockUndo, lockNameForNameCaseUndo } from "./auditUndo";
import { diffMscPatch } from "./auditMsc";

const card = (o: Partial<MscRow>): MscRow => ({ name: "Scrikss Dolma Kalem", stock: 5, lockedFields: [], marginValue: "20", published: true, ...o } as MscRow);

describe("planMscUndo", () => {
  it("eski kayıt (ham değer yok): görünen metinden ad + stok geri döner", () => {
    const p = planMscUndo([
      { field: "name", label: "Ürün Adı", from: "Scrıkss Dolma Kalem", to: "Scrikss Dolma Kalem" },
      { field: "stock", label: "Stok", from: "20", to: "5" },
    ], card({}));
    expect(p.patch).toEqual({ name: "Scrıkss Dolma Kalem", stock: 20 });
    expect(p.skipped).toEqual([]);
  });

  it("sonradan değişen alan atlanır, üstüne yazılmaz", () => {
    const p = planMscUndo([{ field: "stock", label: "Stok", from: "20", to: "5" }], card({ stock: 3 }));
    expect(p.patch).toEqual({});
    expect(p.skipped[0].reason).toBe("alan sonradan değişmiş");
  });

  it("kısaltılmış uzun metin ham değer yoksa geri alınmaz; ham değer varsa alınır", () => {
    const long = "x".repeat(300);
    const shown = "x".repeat(117) + "…";
    const old = planMscUndo([{ field: "longDescription", label: "Uzun Açıklama", from: shown, to: "kısa" }], card({ longDescription: "kısa" }));
    expect(old.patch).toEqual({});
    const raw = planMscUndo([{ field: "longDescription", label: "Uzun Açıklama", from: shown, to: "kısa", fromRaw: long, toRaw: "kısa" }], card({ longDescription: "kısa" }));
    expect(raw.patch).toEqual({ longDescription: long });
  });

  it("kilit geri alınır (kilitlendi → serbest)", () => {
    const p = planMscUndo([{ field: "lock:name", label: "Ürün Adı alanı", from: "serbest", to: "KİLİTLENDİ" }], card({ lockedFields: ["name", "stock"] }));
    expect(p.patch.lockedFields).toEqual(["stock"]);
  });

  it("görseller yalnız ham değerle; boş ad geri yazılmaz; bilinmeyen alan atlanır", () => {
    const p = planMscUndo([
      { field: "images", label: "Görseller", from: "2 görsel", to: "1 görsel" },
      { field: "name", label: "Ürün Adı", from: null, to: "Scrikss Dolma Kalem" },
      { field: "aiFilledAt", label: "aiFilledAt", from: null, to: "x" },
    ], card({}));
    expect(p.patch).toEqual({});
    expect(p.skipped).toHaveLength(3);
  });

  it("diffMscPatch ham değer yazar → geri alma bire bir eski hali kurar", () => {
    const before = card({ images: ["a.jpg", "b.jpg"], marginValue: "20" });
    const changes = diffMscPatch(before, { images: ["c.jpg"], marginValue: "25" });
    const after = card({ images: ["c.jpg"], marginValue: "25" });
    expect(planMscUndo(changes, after).patch).toEqual({ images: ["a.jpg", "b.jpg"], marginValue: "20" });
  });

  it("marj tipi ve yayın durumu metinden geri çevrilir", () => {
    const p = planMscUndo([
      { field: "marginType", label: "Marj Tipi", from: "Yüzde (%)", to: "Sabit Tutar" },
      { field: "published", label: "Yayın Durumu", from: "Taslak", to: "Yayında" },
    ], card({ marginType: "fixed", published: true }));
    expect(p.patch).toEqual({ marginType: "percent", published: false });
  });
});

describe("planManualStockUndo", () => {
  const c = { field: "manualStock:ch1", label: "Manuel ek stok (Faks)", from: "4", to: "10" };
  it("şu anki değer kayıttakiyle aynıysa eski değere döner", () => {
    expect(planManualStockUndo(c, 10)).toEqual({ channelId: "ch1", qty: 4 });
  });
  it("sonradan değişmişse atlanır", () => {
    expect(planManualStockUndo(c, 7)).toEqual({ reason: "alan sonradan değişmiş" });
  });
});

describe("lockNameForNameCaseUndo", () => {
  const ch = [{ field: "name", label: "Ürün Adı", from: "Scrıkss Dolma Kalem", to: "Scrikss Dolma Kalem", fromRaw: "Scrıkss Dolma Kalem", toRaw: "Scrikss Dolma Kalem" }];
  it("ad yazımı kaydı geri alınınca ad kilitlenir (XML yeniden düzeltmesin)", () => {
    const c = card({ lockedFields: ["stock"] });
    const p = lockNameForNameCaseUndo(planMscUndo(ch, c), "name-case", c);
    expect(p.patch.name).toBe("Scrıkss Dolma Kalem");
    expect(new Set(p.patch.lockedFields)).toEqual(new Set(["stock", "name"]));
  });
  it("başka kayıtlarda kilit eklenmez", () => {
    const c = card({});
    const p = lockNameForNameCaseUndo(planMscUndo(ch, c), undefined, c);
    expect(p.patch.lockedFields).toBeUndefined();
  });
  it("ad sonradan değiştiyse (geri alınmıyorsa) kilit de eklenmez", () => {
    const c = card({ name: "Başka Ad" });
    const p = lockNameForNameCaseUndo(planMscUndo(ch, c), "name-case", c);
    expect(p.patch).toEqual({});
  });
});
