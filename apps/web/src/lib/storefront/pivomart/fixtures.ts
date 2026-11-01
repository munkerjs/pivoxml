// Test fikstürleri: gerçek Pivomart bileşen şemalarının (components/*/component.json) kurucunun kullandığı alt kümesi.
import type { PmCatalog } from "./plan";
import { buildDigest, type DigestCard } from "./digest";

export const CATALOG: PmCatalog = {
  version: "0.2.24",
  icons: ["truck", "package", "refresh", "shield-check", "check", "brand-instagram", "headset"],
  presets: [
    { id: "market", title: "Ev, market & genel", text: "Yeşil-turuncu", settings: { tokens: { primary: "#16a34a", secondary: "#ea580c", text: "#1f2937", radius: 12 } },
      layouts: { home: { schema: 1, sections: [{ id: "hero", items: [{ id: "h", c: "promo-banner", v: "hero" }] }, { id: "best", items: [{ id: "b", c: "product-showcase", v: "carousel" }] }] },
        footer: { schema: 1, sections: [{ id: "main", items: [{ id: "fb", c: "footer-brand", v: "default" }] }] } } },
    { id: "moda", title: "Moda", text: "Siyah-beyaz", settings: { tokens: { primary: "#111111", secondary: "#c2410c", text: "#111111" } }, layouts: {} },
  ],
  components: [
    { id: "promo-banner", title: "Banner", category: "content", variants: ["hero", "card"], fields: [
      { key: "image", type: "image" }, { key: "eyebrow", type: "text" }, { key: "title", type: "text" }, { key: "text", type: "text" }, { key: "button", type: "text" },
      { key: "link", type: "link" }, { key: "theme", type: "select", options: ["brand", "dark", "soft", "light"] }, { key: "source", type: "product_source" }, { key: "count", type: "number", min: 0, max: 4 }] },
    { id: "product-showcase", title: "Ürün vitrini", category: "content", variants: ["carousel", "grid", "tabs"], fields: [
      { key: "title", type: "text" }, { key: "more", type: "text" }, { key: "source", type: "product_source" },
      { key: "tabs", type: "repeater", max: 6, fields: [{ key: "label", type: "text" }, { key: "source", type: "product_source" }] },
      { key: "card", type: "select", options: "@card_variants" }, { key: "columns", type: "number", min: 2, max: 6 }] },
    { id: "category-showcase", title: "Kategori vitrini", category: "content", variants: ["circle", "box", "chips"], fields: [
      { key: "title", type: "text" }, { key: "parent", type: "term", taxonomy: "product_cat" }, { key: "limit", type: "number", min: 3, max: 24 },
      { key: "items", type: "repeater", max: 24, fields: [{ key: "term", type: "term" }, { key: "image", type: "image" }, { key: "label", type: "text" }] }] },
    { id: "hero-slider", title: "Slayt", category: "content", variants: ["full", "split"], fields: [
      { key: "slides", type: "repeater", max: 8, fields: [{ key: "image", type: "image" }, { key: "title", type: "text" }, { key: "text", type: "text" }, { key: "button", type: "text" }, { key: "link", type: "link" }] }] },
    { id: "trust-boxes", title: "Güven", category: "content", variants: ["row", "cards"], fields: [
      { key: "items", type: "repeater", max: 6, fields: [{ key: "icon", type: "icon" }, { key: "title", type: "text" }, { key: "text", type: "text" }] }] },
    { id: "faq", title: "SSS", category: "content", variants: ["default", "simple"], fields: [{ key: "title", type: "text" }, { key: "items", type: "repeater", max: 60, fields: [{ key: "q", type: "text" }, { key: "a", type: "richtext" }] }] },
    { id: "brand-strip", title: "Markalar", category: "content", variants: ["logos", "names"], fields: [{ key: "title", type: "text" }, { key: "limit", type: "number", min: 4, max: 40 }] },
    { id: "product-card", title: "Kart", category: "shop", variants: ["shadow", "classic", "minimal"], fields: [] },
  ],
};

const card = (id: string, o: Partial<DigestCard> = {}): DigestCard => ({ id, name: `Ürün ${id}`, sku: `SKU-${id}`, brand: "Acme", category: "Bahçe,Ağaçlar", price: 100, stock: 5, imageCount: 1, descLen: 300, ...o });
export const DIGEST = buildDigest([
  card("a1"), card("a2", { brand: "Beta" }), card("t1", { category: "Bahçe,Tohumlar" }), card("t2", { category: "Bahçe,Tohumlar", stock: 0, imageCount: 0 }),
]);
