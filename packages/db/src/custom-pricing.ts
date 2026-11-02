// Özel paket birim fiyatları: admin TL bazlı birim fiyat girer ("1000 ürün başına X TL" gibi),
// müşteri fiyatlandırma sayfasında kendi paketini kurar → aylık TL = taban ücret + Σ blok×birim fiyat.
// Yapı platform_settings.custom_pricing (jsonb) içinde tutulur; fiyat HER ZAMAN sunucuda hesaplanır.
import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { MODULES, type LimitKey, type ModuleKey } from "./catalog";

export interface CustomPricingDim {
  key: LimitKey;        // limit anahtarı (paket limitine birebir yazılır)
  label: string;        // müşteriye görünen ad
  blockSize: number;    // fiyatlanan blok (örn. 1000 ürün)
  priceTry: number;     // blok başına aylık TL
  min: number;          // seçilebilir alt sınır
  max: number;          // seçilebilir üst sınır
  step: number;         // kaydırma adımı
  def: number;          // varsayılan seçim
  enabled: boolean;     // kapalıysa builder'da görünmez ve fiyata katılmaz
}

export interface CustomPricingModule {
  key: ModuleKey;
  /** core = pakete her zaman dahil (ücretsiz); optional = müşteri seçer (aylık TL); off = satışta sunulmaz. */
  mode: "core" | "optional" | "off";
  priceTry: number;    // optional modülün aylık TL fiyatı
  defaultOn: boolean;  // builder'da varsayılan seçili mi
}

export interface CustomPricingConfig {
  enabled: boolean;          // özel paket satışı açık mı
  baseFeeTry: number;        // aylık taban ücret (TL) — altyapı maliyeti
  yearlyDiscountPct: number; // yıllık ödemede indirim %
  dims: CustomPricingDim[];
  modules: CustomPricingModule[];
}

/** Varsayılan katalog — admin kaydettikçe üzerine yazılır; yeni boyutlar buradan eklenir. */
export const DEFAULT_CUSTOM_PRICING: CustomPricingConfig = {
  enabled: false,
  baseFeeTry: 500,
  yearlyDiscountPct: 20,
  dims: [
    { key: "maxProducts", label: "Havuz Ürünü", blockSize: 1000, priceTry: 100, min: 1000, max: 200_000, step: 1000, def: 10_000, enabled: true },
    { key: "maxMscCards", label: "Satış Kartı (MSC)", blockSize: 100, priceTry: 50, min: 100, max: 50_000, step: 100, def: 1000, enabled: true },
    { key: "maxSuppliers", label: "Tedarikçi", blockSize: 1, priceTry: 20, min: 1, max: 200, step: 1, def: 10, enabled: true },
    { key: "maxFeeds", label: "Feed (XML)", blockSize: 1, priceTry: 30, min: 1, max: 100, step: 1, def: 5, enabled: true },
    { key: "maxChannels", label: "Satış Kanalı (Site/Pazaryeri)", blockSize: 1, priceTry: 150, min: 1, max: 20, step: 1, def: 2, enabled: true },
    { key: "maxUsers", label: "Kullanıcı", blockSize: 1, priceTry: 50, min: 1, max: 50, step: 1, def: 3, enabled: true },
    { key: "maxCompetitorProducts", label: "Rakip Takip Ürünü", blockSize: 100, priceTry: 75, min: 0, max: 10_000, step: 100, def: 0, enabled: true },
    { key: "maxBlogPostsPerMonth", label: "Aylık Blog Yazısı", blockSize: 10, priceTry: 60, min: 0, max: 500, step: 10, def: 0, enabled: true },
    { key: "maxAiRequestsPerMonth", label: "Aylık AI İsteği", blockSize: 100, priceTry: 40, min: 0, max: 50_000, step: 100, def: 0, enabled: true },
    { key: "maxImportsPerDay", label: "Günlük İçe Aktarma", blockSize: 1, priceTry: 10, min: 1, max: 200, step: 1, def: 10, enabled: true },
    { key: "maxAiVisibilityTargets", label: "AI Görünürlük Sitesi", blockSize: 1, priceTry: 100, min: 0, max: 20, step: 1, def: 0, enabled: true },
  ],
  // Çekirdek = temel akış (feed→katalog→yayın→sipariş) her özel pakete dahil; kalanı seçmeli (aylık TL).
  modules: MODULES.map((m): CustomPricingModule => {
    const CORE: string[] = ["suppliers", "imports", "rules", "matching", "products", "msc", "channels", "publishing", "orders", "pricing_rules"];
    const PRICE: Record<string, number> = {
      manual_trigger: 50, custom_fields: 50, product_analysis: 150, taxonomy: 75, shipping: 75,
      competitor_tracking: 200, repricing: 150, blog: 200, ai_visibility: 150, seo: 100, ai_integrations: 100, affiliate: 250,
    };
    return CORE.includes(m.key)
      ? { key: m.key, mode: "core", priceTry: 0, defaultOn: true }
      : { key: m.key, mode: "optional", priceTry: PRICE[m.key] ?? 100, defaultOn: false };
  }),
};

/** Kayıtlı yapı + varsayılanların birleşimi (yeni eklenen boyutlar kaybolmasın diye anahtar bazlı merge). */
export async function getCustomPricing(db: Database = getDb()): Promise<CustomPricingConfig> {
  const row = await db.query.platformSettings.findFirst();
  const saved = (row?.customPricing ?? null) as CustomPricingConfig | null;
  if (!saved) return DEFAULT_CUSTOM_PRICING;
  const savedByKey = new Map((saved.dims ?? []).map((d) => [d.key, d]));
  const savedModByKey = new Map((saved.modules ?? []).map((m) => [m.key, m]));
  return {
    enabled: !!saved.enabled,
    baseFeeTry: Number(saved.baseFeeTry) || 0,
    yearlyDiscountPct: Number(saved.yearlyDiscountPct) || 0,
    dims: DEFAULT_CUSTOM_PRICING.dims.map((def) => ({ ...def, ...(savedByKey.get(def.key) ?? {}) })),
    modules: DEFAULT_CUSTOM_PRICING.modules.map((def) => ({ ...def, ...(savedModByKey.get(def.key) ?? {}) })),
  };
}

export async function setCustomPricing(cfg: CustomPricingConfig, db: Database = getDb()): Promise<void> {
  const row = await db.query.platformSettings.findFirst();
  if (!row) throw new Error("platform_settings satırı yok.");
  await db.update(schema.platformSettings).set({ customPricing: cfg }).where(eq(schema.platformSettings.id, row.id));
}

/** SAF hesap: seçilen miktar + modüllere göre aylık TL. Miktarlar min/max'a sıkıştırılır, blok YUKARI yuvarlanır.
 *  selectedModules: müşterinin işaretlediği SEÇMELİ modüller (core zaten dahil; off/geçersiz anahtarlar yok sayılır). */
export function computeCustomMonthlyTry(cfg: CustomPricingConfig, qty: Partial<Record<LimitKey, number>>, selectedModules: ModuleKey[] = []): { monthlyTry: number; lines: { key: LimitKey; label: string; qty: number; blocks: number; totalTry: number }[]; moduleTry: number } {
  const lines = cfg.dims.filter((d) => d.enabled).map((d) => {
    const raw = Number(qty[d.key] ?? d.def) || 0;
    const q = Math.min(Math.max(raw, d.min), d.max);
    const blocks = d.blockSize > 0 ? Math.ceil(q / d.blockSize) : 0;
    return { key: d.key, label: d.label, qty: q, blocks, totalTry: blocks * d.priceTry };
  });
  const sel = new Set(selectedModules);
  const moduleTry = (cfg.modules ?? []).filter((m) => m.mode === "optional" && sel.has(m.key))
    .reduce((s, m) => s + (Number(m.priceTry) || 0), 0);
  const monthlyTry = (Number(cfg.baseFeeTry) || 0) + lines.reduce((s, l) => s + l.totalTry, 0) + moduleTry;
  return { monthlyTry, lines, moduleTry };
}

/** Satın alınan pakete yazılacak modül listesi: core + seçilen geçerli optional'lar. */
export function customSelectionToModules(cfg: CustomPricingConfig, selectedModules: ModuleKey[] = []): ModuleKey[] {
  const sel = new Set(selectedModules);
  return (cfg.modules ?? []).filter((m) => m.mode === "core" || (m.mode === "optional" && sel.has(m.key))).map((m) => m.key);
}

/** Seçilen miktarları paket limitlerine çevirir (yalnız aktif boyutlar; sıkıştırılmış değerler). */
export function customQtyToLimits(cfg: CustomPricingConfig, qty: Partial<Record<LimitKey, number>>): Partial<Record<LimitKey, number>> {
  const out: Partial<Record<LimitKey, number>> = {};
  for (const d of cfg.dims.filter((x) => x.enabled)) {
    const raw = Number(qty[d.key] ?? d.def) || 0;
    out[d.key] = Math.min(Math.max(raw, d.min), d.max);
  }
  return out;
}
