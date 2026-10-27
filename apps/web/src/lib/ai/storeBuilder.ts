// AI Niş Mağaza Kurucu — tek prompt/niş'ten satışa hazır mağaza planı (tasarım + içerik + ürün kriteri) üretir.
// Tenant'ın kendi AI yapılandırmasını kullanır (getActiveAiConfigForTenant → generateText → extractJson).
import { getActiveAiConfigForTenant, getBrandCategoryFacets } from "@velocity/db";
import { generateText, extractJson } from "./generate";
import { uiStrings } from "@/lib/storefront/i18n";
import type { StoreBlueprint, StoreCompany, StoreDesign, StorePlan, StoreUsp } from "@/lib/storefront/types";

export interface StoreBuilderInput {
  prompt: string;
  storeName?: string;
  company?: Partial<StoreCompany>;
  /** Üretim dili (WP locale, ör. tr_TR). AI TÜM metinleri bu dilde yazar. Varsayılan tr_TR. */
  language?: string;
}

/** WP locale → AI'nın yazacağı dilin insan-okur adı (İngilizce; prompt'a gömülür). */
const LANG_NAME: Record<string, string> = {
  tr_TR: "Turkish", en_US: "English", de_DE: "German", fr_FR: "French", es_ES: "Spanish", it_IT: "Italian",
  pt_PT: "Portuguese", nl_NL: "Dutch", pl_PL: "Polish", ar: "Arabic", ru_RU: "Russian", uk: "Ukrainian",
  fa_IR: "Persian", az: "Azerbaijani", el: "Greek", ro_RO: "Romanian", bg_BG: "Bulgarian", sr_RS: "Serbian",
  he_IL: "Hebrew", hi_IN: "Hindi", id_ID: "Indonesian", zh_CN: "Chinese (Simplified)", ja: "Japanese", ko_KR: "Korean",
};
function langName(locale?: string): string {
  return LANG_NAME[(locale ?? "tr_TR")] ?? "Turkish";
}

function systemPrompt(language?: string): string {
  const lang = langName(language);
  // Metin dili DEĞİŞKEN (sihirbazda seçilen dünya dili); teknik kurallar sabit.
  return `You are an experienced e-commerce store builder. For the given niche you produce a ready-to-sell
WooCommerce store's design + content plan. Return ONLY valid JSON — no explanation, markdown or code fences.
Rules: ALL human-visible text (headings, taglines, hero, USPs, about, CTA, FAQ, product block headings) MUST be
written in fluent, conversion-focused ${lang}. Colors valid hex (#RRGGBB). Fonts valid Google Fonts names
(Poppins, Inter, Montserrat, Nunito, Manrope). USP icons Font Awesome 5 solid class (e.g. "fas fa-truck").
Product shortcodes ONLY WooCommerce product shortcodes (products, featured_products, sale_products,
best_selling_products, product_category). Pick categories ONLY from the provided pool categories.
Do NOT translate technical tokens (shortcodes, hex, font names, icon classes, URLs like /magaza).
GOOGLE MERCHANT CENTER COMPLIANCE (misrepresentation policy — violations get the store suspended), STRICT:
- Never invent facts: no customer counts ("thousands of customers"), ratings, awards, founding year, years of experience,
  team size, warehouse/stock ownership, partnerships, certifications or testimonials.
- No unverifiable or absolute claims: "cheapest", "best price", "100%", "guaranteed", "24/7 support", "same-day shipping",
  "unconditional returns", "limited time", "up to X% off", "original/genuine". No health, miracle or cure claims.
- Never imply being an official/authorized dealer or affiliated with any brand; the store name must NOT contain any
  third-party brand or trademark (e.g. HP, Canon, Brother, Samsung, Epson, Apple, Nike…).
- Do NOT mention shipping speed, delivery times, return periods, discounts or prices anywhere (hero, about, CTA, FAQ):
  the store adds these automatically from its real settings. FAQ answers must stay general (how to order, track, contact).
- Write honest, descriptive, benefit-oriented copy about the product range instead of promises.`;
}

function userPrompt(input: StoreBuilderInput, facets: { brands: string[]; categories: string[] }): string {
  return [
    `Niş / istek: "${input.prompt}"`,
    input.storeName ? `Mağaza adı (verildi, kullan): ${input.storeName}` : "Akılda kalıcı bir mağaza adı öner.",
    `Havuzdaki kategoriler (ürün seçimi + shortcode category için BUNLARDAN seç): ${facets.categories.slice(0, 80).join(", ") || "(yok)"}`,
    `Havuzdaki markalar: ${facets.brands.slice(0, 60).join(", ") || "(yok)"}`,
    "",
    "Şu JSON şemasını doldur (tüm alanlar zorunlu):",
    JSON.stringify(
      {
        design: { accent: "#hex", primary: "#hex", bg: "#hex", text: "#hex", headingFont: "Google Font", bodyFont: "Google Font", template: "modern|minimal|bold" },
        plan: {
          storeName: "",
          tagline: "",
          niche: "",
          hero: { heading: "", sub: "", ctaText: "", ctaUrl: "/magaza" },
          productBlocks: [{ heading: "", shortcode: '[best_selling_products limit="8" columns="4"]' }],
          categoryBand: { heading: "", text: "", ctaText: "", ctaUrl: "/magaza" },
          about: { heading: "", body: "" },
          cta: { heading: "", text: "", ctaText: "", ctaUrl: "/magaza" },
          faq: [{ q: "", a: "" }],
        },
        productSelection: { categories: ["havuz kategorisi"], brands: [], keywords: [], targetCount: 24 },
      },
      null,
      0,
    ),
  ].join("\n");
}

/* ------------------------------------------------------------------ validation */

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v: unknown, fb: string): string => (typeof v === "string" && HEX.test(v.trim()) ? v.trim() : fb);
const str = (v: unknown, fb = ""): string => (typeof v === "string" && v.trim() !== "" ? v.trim() : fb);
const font = (v: unknown, fb: string): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9 ]{2,40}$/.test(s) ? s : fb;
};

/** WooCommerce ürün shortcode whitelist — AI'ın rastgele/zararlı shortcode enjekte etmesini engeller. */
const SC_WHITELIST = /^\[(products|featured_products|sale_products|best_selling_products|recent_products|top_rated_products|product_category|product_categories)\b[^\]]*\]$/;
function safeShortcode(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (SC_WHITELIST.test(s)) {
    // Kategori/marka içindeki değerleri de tehlikeli karakterlerden arındır (yalnız harf/rakam/çizgi/virgül/boşluk/tırnak/=).
    if (/[<>`;{}]/.test(s)) return "";
    return s;
  }
  return "";
}


function normDesign(v: unknown): StoreDesign {
  const d = (v ?? {}) as Record<string, unknown>;
  const template = d.template === "minimal" || d.template === "bold" ? d.template : "modern";
  return {
    accent: hex(d.accent, "#e11d48"),
    primary: hex(d.primary, "#0f172a"),
    bg: hex(d.bg, "#f8fafc"),
    text: hex(d.text, "#0f172a"),
    headingFont: font(d.headingFont, "Poppins"),
    bodyFont: font(d.bodyFont, "Inter"),
    template,
  };
}

function normPlan(v: unknown, storeName: string, language?: string): StorePlan {
  const t = uiStrings(language);
  const p = (v ?? {}) as Record<string, unknown>;
  const hero = (p.hero ?? {}) as Record<string, unknown>;
  const about = (p.about ?? {}) as Record<string, unknown>;
  const cta = (p.cta ?? {}) as Record<string, unknown>;
  const band = (p.categoryBand ?? {}) as Record<string, unknown>;

  const blocksRaw = Array.isArray(p.productBlocks) ? p.productBlocks : [];
  const productBlocks = blocksRaw
    .slice(0, 4)
    .map((b) => ({ heading: str((b as Record<string, unknown>)?.heading, t.menuShop), shortcode: safeShortcode((b as Record<string, unknown>)?.shortcode) }))
    .filter((b) => b.shortcode !== "");
  if (!productBlocks.length) {
    productBlocks.push({ heading: t.blockBest, shortcode: '[best_selling_products limit="8" columns="4"]' }, { heading: t.blockNew, shortcode: '[recent_products limit="8" columns="4"]' });
  }

  const faqRaw = Array.isArray(p.faq) ? p.faq : [];
  const faq = faqRaw
    .slice(0, 6)
    .map((f) => ({ q: str((f as Record<string, unknown>)?.q), a: str((f as Record<string, unknown>)?.a) }))
    .filter((f) => f.q && f.a);

  return {
    storeName: str(p.storeName, storeName),
    tagline: str(p.tagline, ""),
    niche: str(p.niche, ""),
    hero: {
      heading: str(hero.heading, storeName),
      sub: str(hero.sub, ""),
      ctaText: str(hero.ctaText, t.ctaShopNow),
      ctaUrl: safePath(hero.ctaUrl),
    },
    // Güven şeridi AI'dan ALINMAZ: kurulumda gerçek kargo/iade ayarlarından üretilir (merchantFacts.factUsps).
    usps: [],
    productBlocks,
    categoryBand: band.heading ? { heading: str(band.heading), text: str(band.text), ctaText: str(band.ctaText, t.ctaDiscover), ctaUrl: safePath(band.ctaUrl) } : undefined,
    about: { heading: str(about.heading, t.aboutHeading), body: str(about.body, "") },
    cta: { heading: str(cta.heading, t.ctaHeading), text: str(cta.text, ""), ctaText: str(cta.ctaText, t.ctaShopNow), ctaUrl: safePath(cta.ctaUrl) },
    faq: faq.length ? faq : undefined,
  };
}

/** Yalnız site-içi göreli yol (ör. /magaza) — AI'ın harici/zararlı URL koymasını engelle. */
function safePath(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  return /^\/[a-z0-9\-/]*$/i.test(s) ? s : "/magaza";
}

function normSelection(v: unknown, facets: { brands: string[]; categories: string[] }): StoreBlueprint["productSelection"] {
  const sel = (v ?? {}) as Record<string, unknown>;
  // AI değeri whitelist'e küçük-harfle girse de havuzdaki TAM yazıma kanonikleştir — marka filtresi
  // eq(c.brand,...) case-SENSITIVE; yoksa "adidas" ≠ "Adidas" ile sessizce 0 ürün gelirdi.
  const canon = (arr: unknown, facetList: string[]): string[] => {
    const map = new Map(facetList.map((f) => [f.toLowerCase(), f]));
    return Array.isArray(arr)
      ? arr.map(String).map((x) => map.get(x.trim().toLowerCase())).filter((x): x is string => !!x).slice(0, 20)
      : [];
  };
  const keywords = Array.isArray(sel.keywords) ? sel.keywords.map(String).map((k) => k.trim()).filter(Boolean).slice(0, 10) : [];
  const target = Math.max(4, Math.min(100, Math.trunc(Number(sel.targetCount)) || 24));
  return { categories: canon(sel.categories, facets.categories), brands: canon(sel.brands, facets.brands), keywords, targetCount: target };
}

function normCompany(input: StoreBuilderInput, storeName: string): StoreCompany {
  const c = input.company ?? {};
  return {
    legalName: str(c.legalName, storeName),
    email: str(c.email, ""),
    phone: str(c.phone, "") || undefined,
    address: str(c.address, "") || undefined,
    city: str(c.city, "") || undefined,
    mersis: str(c.mersis, "") || undefined,
  };
}

/** AI çıktısını güvenli/tam bir StoreBlueprint'e normalize et (eksikleri doldur, zararlıyı ayıkla). */
export function normalizeBlueprint(parsed: Partial<StoreBlueprint>, input: StoreBuilderInput, facets: { brands: string[]; categories: string[] }): StoreBlueprint {
  const plan = normPlan(parsed.plan, input.storeName || str((parsed.plan as StorePlan | undefined)?.storeName, "Mağazam"), input.language);
  return {
    design: normDesign(parsed.design),
    plan,
    company: normCompany(input, plan.storeName),
    productSelection: normSelection(parsed.productSelection, facets),
    // Dil blueprint'e yazılır → sayfalar/tema/AI aynı tek kaynaktan okur (wc.language ile senkron tutulur).
    language: input.language || "tr_TR",
  };
}

/** Niş → satışa hazır mağaza planı (tasarım + içerik + ürün kriteri). Canlıya DOKUNMAZ (yalnız plan). */
export async function generateStoreBlueprint(tenantId: string, input: StoreBuilderInput): Promise<{ ok: boolean; blueprint?: StoreBlueprint; error?: string }> {
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return { ok: false, error: "Aktif AI yapılandırması yok. Ayarlar > AI'dan model + anahtar seçin." };
  const prompt = str(input.prompt);
  if (!prompt) return { ok: false, error: "Bir niş/istek yazın (ör. 'doğal cilt bakımı mağazası')." };

  const facets = await getBrandCategoryFacets(tenantId).catch(() => ({ brands: [], categories: [] }));
  try {
    const raw = await generateText(cfg, systemPrompt(input.language), userPrompt({ ...input, prompt }, facets), 4000, { feature: "store-builder" });
    const parsed = extractJson<Partial<StoreBlueprint>>(raw);
    return { ok: true, blueprint: normalizeBlueprint(parsed, { ...input, prompt }, facets) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
