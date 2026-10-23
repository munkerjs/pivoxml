// Banner Yönetimi — saf, istemci-güvenli katalog: şablon ayarları, ölçü ön ayarları, modeller, metin yapısı ve
// modele giden istemin kurulması. Sunucu/DB import etmez (istemci bileşenleri de kullanır).

export interface BannerPaletteColor { name: string; hex: string }
export interface BannerComponents {
  eyebrow: boolean;      // üst etiket (küçük, büyük harf, geniş harf aralığı)
  title: boolean;        // başlık 1. satır (koyu, çok büyük)
  titleAccent: boolean;  // başlık 2. satır (vurgu rengi)
  subtitle: boolean;     // alt metin (1-2 kısa satır)
  features: boolean;     // ikonlu özellik satırı (3 adet)
  brandLogo: boolean;    // marka logosu (yüklenirse)
  tagline: boolean;      // alt slogan (ince çizgi + küçük metin)
}
/** Tek bir tasarım dili (ayrı-dil modunda her referans görsel bir dil). */
export interface BannerStyle {
  id: string; name: string; references: string[];
  styleGuide: string; palette: BannerPaletteColor[]; typography: string; layout: string; sceneStyle: string; copyTone: string;
}
/** series = tüm referanslar tek seri/tek dil; separate = her referans ayrı tasarım dili (kampanya alanı: 1,2,3…). */
export type BannerStyleMode = "series" | "separate";

export interface BannerSettings {
  styleMode: BannerStyleMode;
  /** Ayrı-dil modunda tasarım dilleri (referans başına bir). */
  styles: BannerStyle[];
  /** Tasarım dili referansları (örnek banner'lar) — modele stil referansı olarak gider. */
  references: string[];
  /** Referans yüklenince/değişince tasarım dili AI ile otomatik çıkarılsın. */
  autoStyle: boolean;
  styleGuide: string;
  palette: BannerPaletteColor[];
  typography: string;
  layout: string;
  sceneStyle: string;
  /** Metin üslubu (AI metin yazarı için): ton, uzunluk, örnek ifadeler. */
  copyTone: string;
  rules: string;
  components: BannerComponents;
  modelId: string;
  format: "webp" | "jpg" | "png";
  quality: number;
}
export interface BannerFeature { label: string; icon: string }
export interface BannerCopy {
  eyebrow: string; title: string; titleAccent: string; subtitle: string;
  features: BannerFeature[]; brandName: string; tagline: string;
  /** Yüklenen marka logosu (/uploads/...) — yalnız "Marka logosu" açıkken modele gider. */
  logoUrl?: string | null;
}

export const MAX_REFERENCES = 5;
export const MAX_PRODUCTS = 4;
export const MAX_VARIANTS = 4;

export const DEFAULT_COMPONENTS: BannerComponents = { eyebrow: true, title: true, titleAccent: true, subtitle: true, features: true, brandLogo: false, tagline: false };
export const DEFAULT_BANNER_SETTINGS: BannerSettings = {
  styleMode: "series", styles: [], references: [], autoStyle: true, styleGuide: "", palette: [], typography: "", layout: "", sceneStyle: "", copyTone: "", rules: "",
  components: DEFAULT_COMPONENTS, modelId: "fal:nano-banana-pro", format: "webp", quality: 88,
};
export const EMPTY_COPY: BannerCopy = { eyebrow: "", title: "", titleAccent: "", subtitle: "", features: [], brandName: "", tagline: "", logoUrl: null };

export interface BannerSizePreset { id: string; label: string; width: number; height: number }
export const BANNER_SIZE_PRESETS: BannerSizePreset[] = [
  { id: "hero", label: "Ana sayfa slider", width: 1920, height: 1080 },
  { id: "wide", label: "Geniş slider", width: 1920, height: 800 },
  { id: "strip", label: "Şerit banner", width: 1920, height: 600 },
  { id: "category", label: "Kategori banner", width: 1200, height: 400 },
  { id: "square", label: "Kare (sosyal medya)", width: 1080, height: 1080 },
  { id: "portrait", label: "Mobil dikey", width: 1080, height: 1350 },
  { id: "story", label: "Hikâye / Reels", width: 1080, height: 1920 },
];
export const MIN_SIDE = 200;
export const MAX_SIDE = 4096;

export interface BannerModel { id: string; label: string; endpoint: string; priceUsd: number; note: string; maxRefs: number; ratios: string[]; hiRes: boolean }
const ALL_RATIOS = ["21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16"];
export const BANNER_MODELS: BannerModel[] = [
  { id: "fal:nano-banana-pro", label: "Nano Banana Pro", endpoint: "fal-ai/nano-banana-pro/edit", priceUsd: 0.15, maxRefs: 14, ratios: ALL_RATIOS, hiRes: true,
    note: "Yazı ve tasarım dilinde en tutarlı — önerilen" },
  { id: "fal:nano-banana", label: "Nano Banana", endpoint: "fal-ai/nano-banana/edit", priceUsd: 0.039, maxRefs: 10, ratios: ALL_RATIOS, hiRes: false,
    note: "Ucuz deneme; yazılarda hata olasılığı daha yüksek" },
];

/** Görsel yönü hızlı seçimleri (Görsel Stüdyosu kalıpları gibi) — İngilizce sahne tarifi modele gider. */
export const BANNER_DIRECTIONS: { id: string; label: string; prompt: string }[] = [
  { id: "office", label: "Ofis masası", prompt: "products standing on a clean white office desk, soft daylight from a window, blurred office background with plants" },
  { id: "studio", label: "Stüdyo", prompt: "products on a seamless light studio backdrop with soft gradient, premium product lighting, subtle reflections" },
  { id: "workspace", label: "Çalışma alanı", prompt: "products on a designer's workspace with technical drawings and a ruler, cool natural light, shallow depth of field" },
  { id: "school", label: "Okul / kırtasiye", prompt: "products on a bright study table with notebooks and pencils, cheerful natural light" },
  { id: "home", label: "Ev ortamı", prompt: "products in a modern bright living space, warm natural light, cosy but minimal" },
  { id: "dark", label: "Koyu premium", prompt: "products on a dark matte surface with dramatic rim lighting, premium mood" },
  { id: "flatlay", label: "Üstten (flat lay)", prompt: "top-down flat lay composition of the products on a light surface with tidy props" },
];

export const FEATURE_ICONS = ["shield", "printer", "leaf", "pen", "diamond", "gear", "truck", "star", "check", "clock", "droplet", "bolt", "heart", "box", "sparkle", "ruler", "battery", "lock"];

const str = (v: unknown, max: number) => (typeof v === "string" ? v : "").trim().slice(0, max);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
export const clampSide = (n: unknown, d: number) => { const x = Math.round(Number(n)); return Number.isFinite(x) ? Math.min(MAX_SIDE, Math.max(MIN_SIDE, x)) : d; };

const sanitizeRefs = (v: unknown) => (Array.isArray(v) ? v : []).filter((u): u is string => typeof u === "string" && /^(\/uploads\/|https:\/\/)/.test(u)).slice(0, MAX_REFERENCES);
const sanitizePalette = (v: unknown): BannerPaletteColor[] => (Array.isArray(v) ? v : []).map((p) => {
  const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
  const hex = str(o.hex, 9);
  return { name: str(o.name, 40), hex: /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : "" };
}).filter((p) => p.hex).slice(0, 8);
export function sanitizeStyle(raw: unknown, i = 0): BannerStyle {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: /^[a-z0-9-]{4,40}$/i.test(String(r.id ?? "")) ? String(r.id) : `s${i + 1}-${Math.random().toString(36).slice(2, 8)}`,
    name: str(r.name, 40) || `Tasarım dili ${i + 1}`, references: sanitizeRefs(r.references).slice(0, 1),
    styleGuide: str(r.styleGuide, 2000), palette: sanitizePalette(r.palette), typography: str(r.typography, 800), layout: str(r.layout, 800),
    sceneStyle: str(r.sceneStyle, 800), copyTone: str(r.copyTone, 800),
  };
}

export function sanitizeBannerSettings(raw: unknown): BannerSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const comp = (r.components && typeof r.components === "object" ? r.components : {}) as Record<string, unknown>;
  return {
    styleMode: r.styleMode === "separate" ? "separate" : "series",
    styles: (Array.isArray(r.styles) ? r.styles : []).slice(0, MAX_REFERENCES).map((x, i) => sanitizeStyle(x, i)),
    references: sanitizeRefs(r.references),
    autoStyle: bool(r.autoStyle, true),
    styleGuide: str(r.styleGuide, 2000), typography: str(r.typography, 800), layout: str(r.layout, 800),
    sceneStyle: str(r.sceneStyle, 800), copyTone: str(r.copyTone, 800), rules: str(r.rules, 800),
    palette: sanitizePalette(r.palette),
    components: {
      eyebrow: bool(comp.eyebrow, DEFAULT_COMPONENTS.eyebrow), title: bool(comp.title, DEFAULT_COMPONENTS.title),
      titleAccent: bool(comp.titleAccent, DEFAULT_COMPONENTS.titleAccent), subtitle: bool(comp.subtitle, DEFAULT_COMPONENTS.subtitle),
      features: bool(comp.features, DEFAULT_COMPONENTS.features), brandLogo: bool(comp.brandLogo, DEFAULT_COMPONENTS.brandLogo),
      tagline: bool(comp.tagline, DEFAULT_COMPONENTS.tagline),
    },
    modelId: BANNER_MODELS.some((m) => m.id === r.modelId) ? String(r.modelId) : DEFAULT_BANNER_SETTINGS.modelId,
    format: r.format === "jpg" || r.format === "png" ? r.format : "webp",
    quality: Math.min(100, Math.max(50, Math.round(Number(r.quality) || DEFAULT_BANNER_SETTINGS.quality))),
  };
}

export function sanitizeCopy(raw: unknown): BannerCopy {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const feats = Array.isArray(r.features) ? r.features : [];
  const logo = typeof r.logoUrl === "string" && /^\/uploads\//.test(r.logoUrl) ? r.logoUrl : null;
  return {
    eyebrow: str(r.eyebrow, 60), title: str(r.title, 60), titleAccent: str(r.titleAccent, 80), subtitle: str(r.subtitle, 160),
    features: feats.map((f) => {
      const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
      const icon = str(o.icon, 20).toLowerCase();
      return { label: str(o.label, 40), icon: FEATURE_ICONS.includes(icon) ? icon : "check" };
    }).filter((f) => f.label).slice(0, 4),
    brandName: str(r.brandName, 40), tagline: str(r.tagline, 60), logoUrl: logo,
  };
}

const RATIO_VAL: Record<string, number> = { "21:9": 21 / 9, "16:9": 16 / 9, "3:2": 1.5, "4:3": 4 / 3, "5:4": 1.25, "1:1": 1, "4:5": 0.8, "3:4": 0.75, "2:3": 2 / 3, "9:16": 9 / 16 };
/** Hedef ölçüye en yakın model en-boy oranı (sonuç kesin px'e kırpılarak getirilir). */
export function bannerRatio(width: number, height: number, allowed: string[] = ALL_RATIOS): string {
  const r = width / Math.max(1, height);
  return allowed.reduce((best, k) => (Math.abs(Math.log((RATIO_VAL[k] ?? 1) / r)) < Math.abs(Math.log((RATIO_VAL[best] ?? 1) / r)) ? k : best), allowed[0]);
}

/** Hedef oran modelin oranından belirgin farklıysa (>%4 kırpma) güvenli bant: kalan yüzde + kırpılan eksen. */
export function safeArea(width: number, height: number, allowed: string[] = ALL_RATIOS): { pct: number; axis: "height" | "width" } | null {
  const target = width / Math.max(1, height), gen = RATIO_VAL[bannerRatio(width, height, allowed)] ?? target;
  const keep = target > gen ? gen / target : target / gen; // korunan oran (0–1)
  if (keep > 0.96) return null;
  return { pct: Math.floor(keep * 100), axis: target > gen ? "height" : "width" };
}

export interface BannerPromptInput {
  /** Modelin desteklediği oranlar (güvenli alan hesabı); verilmezse tüm oranlar. */
  modelRatios?: string[];
  siteName?: string | null; width: number; height: number; settings: BannerSettings; copy: BannerCopy;
  products: { name: string; brand?: string | null }[]; direction?: string;
  refCount: number; hasLogo: boolean;
}

/** Modele giden tam istem. Görsel sırası: 1..refCount = stil referansları, ardından (varsa) logo, ardından ürün fotoğrafları. */
export function buildBannerPrompt(i: BannerPromptInput): string {
  const s = i.settings, c = i.copy, comp = s.components;
  const q = (t: string) => `"${t.replace(/"/g, "'")}"`;
  const orientation = i.width > i.height * 1.15 ? "landscape" : i.height > i.width * 1.15 ? "portrait" : "square";
  let idx = 0;
  const refRange = i.refCount ? `images ${idx + 1}–${(idx += i.refCount)}` : "";
  const logoIdx = i.hasLogo ? ++idx : 0;
  const prodRange = i.products.length ? `images ${idx + 1}–${idx + i.products.length}` : "";

  const text: string[] = [];
  if (comp.brandLogo && i.hasLogo) text.push(`- Brand logo: reproduce the logo from image ${logoIdx} exactly (same shape, colors and lettering) at the top of the text block; do not redraw or restyle it.`);
  if (comp.eyebrow && c.eyebrow) text.push(`- Eyebrow (small, uppercase, very wide letter-spacing): ${q(c.eyebrow)}`);
  if (comp.title && c.title) text.push(`- Headline line 1 (very large, extra bold, dark primary color): ${q(c.title)}`);
  if (comp.titleAccent && c.titleAccent) text.push(`- Headline line 2 (large, bold, accent color): ${q(c.titleAccent)}`);
  if (comp.subtitle && c.subtitle) text.push(`- Subtitle (regular weight, 1–2 short lines, muted dark): ${q(c.subtitle)}`);
  if (comp.features && c.features.length) {
    text.push(`- Feature row: ${c.features.length} items side by side, each a thin outline icon inside a soft light circle with a short label under it: ${c.features.map((f) => `${q(f.label)} (icon: ${f.icon})`).join(", ")}`);
  }
  if (comp.tagline && c.tagline) text.push(`- Tagline at the bottom of the text block, small with wide letter-spacing after a short thin line: ${q(c.tagline)}`);

  const palette = s.palette.length ? s.palette.map((p) => `${p.name || "color"} ${p.hex}`).join(", ") : "";
  // Model en yakın orandan üretir, sonuç hedefe ortadan kırpılır → kırpılacak kenarlarda metin/ürün olmasın.
  const safe = safeArea(i.width, i.height, i.modelRatios);
  return [
    `Design a finished, professional e-commerce website banner (${orientation}, ${i.width}×${i.height}px composition)${i.siteName ? ` for the Turkish online store "${i.siteName}"` : ""}.`,
    refRange ? `DESIGN LANGUAGE — ${refRange} are style references from this store's existing banners. Match them closely: same layout grid and margins, typography style and weights, color palette, icon style, spacing, lighting, mood and overall finish, so the new banner looks like part of the same series. Do NOT copy their products or texts.` : "",
    s.styleGuide ? `Style guide: ${s.styleGuide}` : "",
    palette ? `Color palette: ${palette}.` : "",
    s.typography ? `Typography: ${s.typography}` : "",
    s.layout ? `Layout: ${s.layout}` : "",
    safe ? `SAFE AREA: the final banner is cropped to the central ${safe.pct}% of the image ${safe.axis}. Keep ALL text, icons and products inside that central band; use only background in the outer ${Math.round((100 - safe.pct) / 2)}% on each side (${safe.axis === "height" ? "top and bottom" : "left and right"}).` : "",
    text.length ? `TEXT — render EXACTLY these Turkish texts, character for character, with correct Turkish letters (ç ğ ı İ ö ş ü), crisp and legible, and NO other text anywhere:\n${text.join("\n")}` : "Do not add any text.",
    prodRange ? `PRODUCTS — ${prodRange} are photos of the real products${i.products.length ? ` (${i.products.map((p) => p.name).join("; ")})` : ""}. Feature them as the hero of the scene, faithfully preserving their exact shape, packaging, printed labels, logos, colors and proportions. Do not redesign packaging, do not invent new label text, do not add other products.` : "",
    s.sceneStyle ? `Scene style: ${s.sceneStyle}` : "",
    i.direction ? `Scene for this banner: ${i.direction}` : "",
    `Never add prices, discount badges, buttons, website addresses, navigation arrows, watermarks or placeholder text.${s.rules ? ` ${s.rules}` : ""}`,
  ].filter(Boolean).join("\n\n");
}

/** Üretilecek tasarım dilleri: seri modunda şablonun kendisi (tek dil), ayrı-dil modunda her dil kendi referansı ve
 *  alanlarıyla (bileşenler/kurallar/model şablondan ortak). */
export function effectiveStyles(s: BannerSettings): { id: string; name: string; settings: BannerSettings }[] {
  if (s.styleMode !== "separate" || !s.styles.length) return [{ id: "series", name: "Şablon", settings: s }];
  return s.styles.map((st) => ({
    id: st.id, name: st.name,
    settings: { ...s, references: st.references, styleGuide: st.styleGuide, palette: st.palette, typography: st.typography, layout: st.layout, sceneStyle: st.sceneStyle, copyTone: st.copyTone },
  }));
}
