import { describe, it, expect } from "vitest";
import { explodeVariants } from "./variantSplit";
import type { FeedProductInput, VariantSplitConfig } from "@velocity/db";

const base = (over: Partial<FeedProductInput> = {}): FeedProductInput => ({
  feedId: "f", matchValue: "UKE011-003.060.GAB7/7_GRİ", sku: "UKE011-003.060.GAB7/7_GRİ",
  name: "Royal Kışlık Pantolon", price: "886.70", stock: 355, dataHash: "BASEHASH", images: [], ...over,
});
const cfg: VariantSplitConfig = { enabled: true, listPath: "variants.variant", stockPath: "quantity", sizeLabel: "Beden", colorLabel: "Renk" };
const vr = (renk: string, beden: string, q: number) => ({ name1: "Renk", value1: renk, name2: "Beden", value2: beden, quantity: String(q) });

describe("explodeVariants — renk/beden patlatma", () => {
  it("kapalıysa base döner", () => {
    expect(explodeVariants(base(), { variants: { variant: [vr("GRİ", "XL", 47)] } }, { ...cfg, enabled: false })).toEqual([base()]);
  });

  it("çok bedenli: her beden ayrı ürün, ad+SKU+stok doğru (renk başlığı büyür, beden verbatim)", () => {
    const node = { variants: { variant: [vr("GRİ", "S", 70), vr("GRİ", "XL", 47), vr("GRİ", "2XL", 79)] } };
    const out = explodeVariants(base(), node, cfg);
    expect(out.map((p) => p.name)).toEqual([
      "Royal Kışlık Pantolon Gri S", "Royal Kışlık Pantolon Gri XL", "Royal Kışlık Pantolon Gri 2XL",
    ]);
    expect(out.map((p) => p.matchValue)).toEqual([
      "UKE011-003.060.GAB7/7_GRİ_S", "UKE011-003.060.GAB7/7_GRİ_XL", "UKE011-003.060.GAB7/7_GRİ_2XL",
    ]);
    expect(out.map((p) => p.sku)).toEqual(out.map((p) => p.matchValue));
    expect(out.map((p) => p.stock)).toEqual([70, 47, 79]);
  });

  it("0 stoklu bedenler de ürün olur (stok 0)", () => {
    const node = { variants: { variant: [vr("GRİ", "XS", 0), vr("GRİ", "S", 70)] } };
    const out = explodeVariants(base(), node, cfg);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ matchValue: "UKE011-003.060.GAB7/7_GRİ_XS", stock: 0 });
  });

  it("per-beden stok değişince dataHash değişir (upsert kaçmaz)", () => {
    const a = explodeVariants(base(), { variants: { variant: [vr("GRİ", "XL", 47)] } }, cfg)[0];
    const b = explodeVariants(base(), { variants: { variant: [vr("GRİ", "XL", 40)] } }, cfg)[0];
    expect(a.matchValue).toBe(b.matchValue);
    expect(a.dataHash).not.toBe(b.dataHash);
  });

  it("STD beden + renk: renk ada eklenir, SKU son-eki yok (STD), stok varyanttan", () => {
    const b = base({ matchValue: "TKU021-008_MAVİ", sku: "TKU021-008_MAVİ", name: "3m Baret" });
    const out = explodeVariants(b, { variants: { variant: [{ name1: "Renk", value1: "MAVİ", name2: "Beden", value2: "STD", quantity: "62" }] } }, cfg);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "3m Baret Mavi", matchValue: "TKU021-008_MAVİ", stock: 62 });
  });

  it("tek STD beden, renk YOK: ad/SKU base ile aynı ama stok VARYANTTAN gelir (base'e dönmez)", () => {
    const b = base({ matchValue: "X1", sku: "X1", name: "Ürün", stock: null });
    const out = explodeVariants(b, { variants: { variant: [{ name1: "Beden", value1: "STD", quantity: "40" }] } }, cfg);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "Ürün", matchValue: "X1", stock: 40 }); // varyant stoğu (40) alınır, base.stock(null) değil
  });

  it("binlik ayraçlı stok doğru okunur (1.679 = 1679, 1000× hatası yok)", () => {
    const out = explodeVariants(base(), { variants: { variant: [vr("GRİ", "XL", 0)] } }, cfg);
    void out;
    const big = explodeVariants(base(), { variants: { variant: [{ name1: "Renk", value1: "GRİ", name2: "Beden", value2: "XL", quantity: "1.679" }] } }, cfg);
    expect(big[0].stock).toBe(1679);
  });

  it("varyant yoksa base döner", () => {
    expect(explodeVariants(base(), { foo: "bar" }, cfg)).toEqual([base()]);
  });

  it("tek varyant object (dizi değil) da işlenir", () => {
    const out = explodeVariants(base(), { variants: { variant: vr("GRİ", "M", 46) } }, cfg);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "Royal Kışlık Pantolon Gri M", matchValue: "UKE011-003.060.GAB7/7_GRİ_M", stock: 46 });
  });

  it("DOĞRUDAN yol modu (colorPath/sizePath): self-describing value1/value2 seçilebilir", () => {
    const pathCfg: VariantSplitConfig = { enabled: true, listPath: "variants.variant", colorPath: "value1", sizePath: "value2", stockPath: "quantity" };
    const out = explodeVariants(base(), { variants: { variant: [vr("GRİ", "XL", 47)] } }, pathCfg);
    expect(out[0]).toMatchObject({ name: "Royal Kışlık Pantolon Gri XL", matchValue: "UKE011-003.060.GAB7/7_GRİ_XL", stock: 47 });
  });

  it("FARKLI feed yapısı: doğrudan <color>/<size>/<stock> alanları", () => {
    const b = base({ matchValue: "ABC", sku: "ABC", name: "Tişört" });
    const node = { variants: { variant: [
      { color: "Kırmızı", size: "M", stock: "5" },
      { color: "Kırmızı", size: "L", stock: "0" },
    ] } };
    const out = explodeVariants(b, node, { enabled: true, listPath: "variants.variant", colorPath: "color", sizePath: "size", stockPath: "stock" });
    expect(out).toEqual([
      expect.objectContaining({ name: "Tişört Kırmızı M", matchValue: "ABC_M", stock: 5 }),
      expect.objectContaining({ name: "Tişört Kırmızı L", matchValue: "ABC_L", stock: 0 }),
    ]);
  });

  it("yalnız beden (renk yok): ad = ürün + beden, colorPath boş", () => {
    const b = base({ matchValue: "X", sku: "X", name: "Ürün" });
    const out = explodeVariants(b, { variants: { variant: [{ size: "M", stock: "9" }] } }, { enabled: true, listPath: "variants.variant", sizePath: "size", stockPath: "stock" });
    expect(out[0]).toMatchObject({ name: "Ürün M", matchValue: "X_M", stock: 9 });
  });
});
