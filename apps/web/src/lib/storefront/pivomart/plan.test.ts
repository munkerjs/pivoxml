import { describe, expect, it } from "vitest";
import { buildPlanPrompt, parsePlan } from "./plan";
import { CATALOG, DIGEST } from "./fixtures";

const input = { niche: "ağaç ve fidan satışı", handlingDays: 2, returnDays: 14 };

describe("buildPlanPrompt", () => {
  it("şablon iskeleti, bileşen alanları, ikonlar ve özet istemde", () => {
    const { system, user } = buildPlanPrompt(CATALOG, DIGEST, input);
    expect(system).toContain("truck, package");
    expect(system).toContain("{ucretsiz_kargo_esigi}");
    expect(user).toContain("- market: Ev, market & genel");
    expect(user).toContain("hero[promo-banner:hero]");
    expect(user).toContain("- product-showcase (carousel|grid|tabs)");
    expect(user).toContain("C1 | Ağaçlar");
    expect(user).not.toContain("image=image");
  });
});

describe("parsePlan", () => {
  const raw = JSON.stringify({
    preset: "market", storeName: "Fidan Evi", tagline: "Bahçeniz için", colors: { primary: "#2e7d32", secondary: "zzz", text: "#222222" }, radius: 40,
    header: "compact", card: "classic", archive: "yok", footer: "columns",
    announcement: "{ucretsiz_kargo_esigi} ve üzeri kargo bedava", footerAbout: "Fidan uzmanı", about: "<p>Biz…</p><script>x</script>",
    lists: [{ slug: "Çok Satanlar", title: "Çok Satanlar", type: "best", text: "En sevilenler" }, { slug: "x", title: "X", type: "kotu" }],
    sections: [
      { id: "hero", items: [
        { id: "h1", c: "promo-banner", v: "hero", p: { title: "Ağaçlar burada", theme: "neon", source: { type: "category", term: "C1", limit: 3 }, link: { ref: "C1" }, image: "http://x" }, imagePrompt: "young trees in nursery" },
        { id: "h2", c: "promo-banner", v: "card", p: { title: "Beta", source: { type: "brand", term: "B9" }, link: { list: "cok-satanlar" } } },
      ] },
      { id: "vitrin", items: [{ id: "s1", c: "product-showcase", v: "tabs", p: { title: "Seçtiklerimiz", tabs: [{ label: "Ağaç", source: { type: "ids", ids: ["P1", "P99"] } }, { label: "Hepsi", source: { type: "latest", limit: 99 } }], card: "classic", columns: 9 } }] },
      { id: "cats", items: [{ id: "c", c: "category-showcase", v: "circle", p: { title: "Kategoriler", items: [{ term: "C1", label: "Ağaç" }, { term: "C77" }] } }] },
      { id: "trust", items: [{ id: "t", c: "trust-boxes", v: "row", p: { items: [{ icon: "truck", title: "Hızlı", text: "{hazirlik_gunu} günde kargoda" }, { icon: "rocket", title: "En ucuz fiyat", text: "x" }] } }] },
      { id: "kotu", items: [{ id: "k", c: "yok-bilesen", v: "x" }] },
    ],
    faq: [{ q: "Kargo?", a: "<p>{kargo_ucreti}</p>" }],
  });
  const { plan, warnings, dropped } = parsePlan(raw, CATALOG, DIGEST, input);

  it("kimlik, renk, varyantlar şemaya göre", () => {
    expect(plan).toMatchObject({ preset: "market", storeName: "Fidan Evi", header: "compact", card: "classic", archive: "sidebar-left", radius: 24 });
    expect(plan.colors).toEqual({ primary: "#2e7d32", secondary: "#ea580c", text: "#222222" });
    expect(plan.about).not.toContain("script");
  });
  it("listeler slug'lanır, geçersiz tür atılır", () => {
    expect(plan.lists).toEqual([{ slug: "cok-satanlar", title: "Çok Satanlar", type: "best", text: "En sevilenler" }]);
  });
  it("bileşen alanları temizlenir; başvurular doğrulanır", () => {
    const [h1, h2] = plan.sections[0].items;
    expect(h1.p).toEqual({ title: "Ağaçlar burada", source: { type: "category", term: "C1", limit: 3 }, link: { kind: "cat", key: "C1", label: "" } });
    expect(h1.imagePrompt).toBe("young trees in nursery");
    expect(h2.p.source).toEqual({ type: "best_selling", limit: 10 });
    expect(h2.p.link).toEqual({ kind: "list", key: "cok-satanlar", label: "" });
    const s1 = plan.sections[1].items[0];
    expect(s1.p.tabs).toEqual([{ label: "Ağaç", source: { type: "ids", ids: ["P1"], limit: 10 } }, { label: "Hepsi", source: { type: "latest", limit: 24 } }]);
    expect(s1.p.columns).toBe(6);
    expect(s1.p.card).toBe("classic");
    expect(plan.sections[2].items[0].p.items).toEqual([{ term: "C1", label: "Ağaç" }]);
    expect((plan.sections[3].items[0].p.items as { icon: string }[]).map((r) => r.icon)).toEqual(["truck", "check"]);
  });
  it("bilinmeyen bileşen düşer ve raporlanır; boş bölüm kalmaz", () => {
    expect(dropped).toEqual(["kotu/yok-bilesen:x"]);
    expect(plan.sections.map((s) => s.id)).toEqual(["hero", "vitrin", "cats", "trust"]);
  });
  it("Merchant riskli ifadesi uyarılır", () => {
    expect(warnings.some((w) => /en ucuz/.test(w.why))).toBe(true);
  });
  it("bozuk yanıtta ilk şablon ve boş bölüm", () => {
    const r = parsePlan("bozuk", CATALOG, DIGEST, { ...input, storeName: "Ad" });
    expect(r.plan.preset).toBe("market");
    expect(r.plan.storeName).toBe("Ad");
    expect(r.plan.sections).toEqual([]);
  });
});
