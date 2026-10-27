import { describe, expect, it } from "vitest";
import { claimWarnings, factUsps, merchantChecklist, storeFacts } from "./merchantFacts";
import type { StoreBlueprint } from "./types";

const bp = (over: Partial<StoreBlueprint> = {}): StoreBlueprint => ({
  language: "tr_TR",
  design: { accent: "#000000", primary: "#000000", bg: "#ffffff", text: "#000000", headingFont: "Poppins", bodyFont: "Inter", template: "modern" },
  company: { legalName: "Lider Kırtasiye Ltd. Şti.", email: "info@lider.com.tr", phone: "0212 555 44 33", address: "Atatürk Cad. No:12 Kat:2", city: "İstanbul" },
  plan: {
    storeName: "Lider", tagline: "", niche: "kırtasiye",
    hero: { heading: "Kırtasiye ürünleri", sub: "", ctaText: "", ctaUrl: "/magaza" },
    usps: [], productBlocks: [], about: { heading: "", body: "" }, cta: { heading: "", text: "", ctaText: "", ctaUrl: "" },
  },
  wc: { currency: "TRY", taxIncluded: true, flatShipping: "", freeShippingMin: "750", comingSoon: false, handlingDays: 2, returnDays: 14 },
  productSelection: { categories: [], brands: [], keywords: [], targetCount: 0 },
  ...over,
} as StoreBlueprint);

describe("Merchant uyumu", () => {
  it("gerçek ayarlardan güven şeridi", () => {
    const u = factUsps(bp());
    expect(u[0]).toMatchObject({ title: "Ücretsiz Kargo", text: "750 ₺ ve üzeri siparişlerde" });
    expect(u.find((x) => x.title === "Kolay İade")?.text).toBe("Teslimattan itibaren 14 gün içinde iade");
    expect(storeFacts(bp({ wc: { ...bp().wc!, returnDays: 3 } })).returnDays).toBe(14); // yasal alt sınır
  });
  it("sahte kimlik kurulumu engeller", () => {
    const c = merchantChecklist(bp({ company: { legalName: "Velocity Demo Ticaret A.Ş.", email: "demo@velocity.local", phone: "+90 212 000 00 00", address: "Örnek Mah.", city: "" } }));
    expect(c.filter((x) => x.blocking && !x.ok).map((x) => x.key).sort()).toEqual(["address", "email", "legal", "phone"]);
    expect(merchantChecklist(bp(), "https://lider.com.tr").filter((x) => x.blocking && !x.ok)).toEqual([]);
  });
  it("riskli iddiaları yakalar", () => {
    const b = bp();
    b.plan.hero.sub = "Aynı gün kargo, en ucuz fiyat garantisi!";
    b.plan.faq = [{ q: "Ürünler orijinal mi?", a: "Evet %100 orijinal" }];
    const why = claimWarnings(b).map((w) => w.why).join(" | ");
    expect(why).toMatch(/aynı gün/);
    expect(why).toMatch(/en ucuz/);
    expect(why).toMatch(/garanti/);
    expect(why).toMatch(/orijinal/);
    expect(why).toMatch(/%100/);
  });
});
