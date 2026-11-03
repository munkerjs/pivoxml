// AI Mağaza Kurucu (Pivomart) — mağaza planı: istem + doğrulama (SAF). AI, siteden okunan şablonlardan (presets) birini
// seçer ve TÜM bileşenleri içerikleriyle doldurur (başlık/metin/buton, ürün kaynakları, kategori öğeleri, ikonlar, bağlantılar).
// Ürün/kategori/marka başvuruları YALNIZ katalog özetindeki numaralarla (P#/C#/B#) olur; doğrulayıcı bileşen şemasına göre
// her alanı temizler, numara dışı başvuruyu düşürür, Merchant riskli ifadelerini uyarı olarak toplar.
import { textClaims, type ClaimWarning } from "../merchantFacts";
import type { CatalogDigest } from "./digest";
import { digestText } from "./digest";

export interface PmField { key: string; type: string; label?: string; options?: unknown; min?: number; max?: number; default?: unknown; fields?: PmField[]; taxonomy?: string }
export interface PmComponent { id: string; title: string; category: string; variants: string[]; fields: PmField[] }
export interface PmLayoutItem { id: string; c: string; v: string; p?: Record<string, unknown>; span?: Record<string, number> }
export interface PmLayout { schema?: number; sections: { id: string; settings?: Record<string, unknown>; items: PmLayoutItem[] }[] }
export interface PmPreset { id: string; title: string; text: string; settings: Record<string, unknown>; layouts: { home?: PmLayout; footer?: PmLayout } }
/** Siteden (GET /pivomart/presets) gelen katalog. */
export interface PmCatalog { presets: PmPreset[]; components: PmComponent[]; icons: string[]; version?: string }

/** Bağlantı (çözümleme kurulumda): kategori / marka / liste sayfası / sayfa / adres. */
export type PmLink = { kind: "cat" | "brand" | "list" | "page" | "url"; key: string; label: string };
export interface PmItem { id: string; c: string; v: string; p: Record<string, unknown>; span?: Record<string, number>; imagePrompt?: string }
export interface PmSection { id: string; enabled: boolean; settings?: Record<string, unknown>; items: PmItem[] }
export interface PmList { slug: string; title: string; type: "best" | "new" | "sale" | "lowstock" | "bundle" | "freeship" | "campaign"; text: string }
export interface PmPlan {
  preset: string; storeName: string; tagline: string;
  colors: { primary: string; secondary: string; text: string }; radius: number;
  header: string; card: string; archive: string; footer: string;
  announcement: string; footerAbout: string; about: string;
  sections: PmSection[];
  lists: PmList[];
  faq: { q: string; a: string }[];
}

/** Yapısal varyantlar (tema şeması; header/kart/kategori/footer bileşen kataloğuna girmez). */
export const PM_OPTIONS = {
  header: ["search-center", "two-row", "compact"],
  card: ["shadow", "bordered", "classic", "minimal", "list", "centered", "icons", "slide", "expand"],
  archive: ["sidebar-left", "offcanvas", "top"],
  footer: ["columns", "centered", "minimal"],
  listTypes: ["best", "new", "sale", "lowstock", "bundle", "freeship", "campaign"],
  sourceTypes: ["latest", "best_selling", "most_viewed", "low_stock", "on_sale", "featured", "category", "brand", "ids"],
  orderby: ["default", "date", "price", "price-desc", "popularity", "rating", "rand"],
} as const;
/** Kurucunun kullandığı bileşenler (yapısal/sistem olanlar hariç). */
export const BUILDER_COMPONENTS = ["hero-slider", "promo-banner", "banner", "product-showcase", "category-showcase", "brand-strip", "marquee", "trust-boxes", "rich-text", "image-text", "faq", "newsletter", "spacer"];

export interface PlanInput { niche: string; storeName?: string; language?: string; handlingDays?: number; freeShippingMin?: number | null; returnDays?: number }

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9-]{1,32}$/;
const strip = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
const richtext = (s: unknown) => (typeof s === "string" ? s.replace(/<(script|style|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "").trim().slice(0, 4000) : "");
const slugify = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c").normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const optValues = (o: unknown): string[] => (Array.isArray(o) ? o.map((x) => (typeof x === "object" && x && "value" in x ? String((x as { value: unknown }).value) : String(x))) : []);

/** Şablon iskeleti (istem için kısa): bölüm → "bileşen:varyant(alanlar)". */
function presetSkeleton(p: PmPreset): string {
  const secs = (p.layouts.home?.sections ?? []).map((s) => `${s.id}[${s.items.map((i) => `${i.c}:${i.v}`).join(" + ")}]`).join(", ");
  return `- ${p.id}: ${p.title} — ${p.text}\n  anasayfa: ${secs}`;
}

/** Bileşen alan şeması (istem için kısa). */
function componentSchema(c: PmComponent): string {
  const f = (x: PmField): string => {
    if (x.type === "repeater") {
      const sub = (x.fields ?? []).filter((y) => y.type !== "image" && y.type !== "product").map(f); // tek ürün (ör. görsel için ürün): AI yazmaz
      if ((x.fields ?? []).some((y) => y.type === "image")) sub.push("imagePrompt=metin");
      return `${x.key}=[{${sub.join(", ")}}]${x.max ? `≤${x.max}` : ""}`;
    }
    if (x.type === "select") return `${x.key}=${optValues(x.options).join("|") || "seçim"}`;
    if (x.type === "number") return `${x.key}=sayı${x.min != null ? ` ${x.min}-${x.max}` : ""}`;
    return `${x.key}=${x.type}`;
  };
  return `- ${c.id} (${c.variants.join("|")}): ${c.fields.filter((x) => !["image", "image_mobile", "bg", "card", "source_note"].includes(x.key) && x.type !== "image" && x.type !== "product").map(f).join("; ")}`;
}

/** Plan istemi. */
export function buildPlanPrompt(cat: PmCatalog, digest: CatalogDigest, input: PlanInput): { system: string; user: string } {
  const comps = cat.components.filter((c) => BUILDER_COMPONENTS.includes(c.id));
  const system = `Sen deneyimli bir e-ticaret mağaza tasarımcısı ve metin yazarısın. Pivomart temasıyla ANAHTAR TESLİM bir mağaza ana sayfası kuracaksın.
Elindekiler: mağazanın niş tarifi, KATALOG ÖZETİ (numaralı kategoriler C#, markalar B#, ürünler P#), hazır şablonlar ve bileşen alan şeması.

GÖREV:
1. Nişe ve kataloğa en uygun şablonu seç ("preset"). Renkleri (primary, secondary, text — hex, okunaklı kontrast) nişe göre belirle.
2. Seçtiğin şablonun bölümlerini temel al; bölüm ekleyebilir, çıkarabilir (enabled:false), sırasını ve varyantını değiştirebilirsin. Yalnız şemadaki bileşenleri kullan.
3. HER bileşenin TÜM içerik alanlarını doldur: başlıklar, metinler, buton metinleri, bağlantılar, ürün kaynakları, kategori öğeleri, ikonlar, SSS.
   - Ürün kaynağı (source/tabs[].source): {"type":"category","term":"C#"} | {"type":"brand","term":"B#"} | {"type":"ids","ids":["P#",…]} | {"type":"best_selling"|"latest"|"on_sale"|"featured"} + "limit" (≤24).
     Kataloğu ANALİZ et: en kalabalık ve stoklu kategorilere vitrin aç, güçlü markaları öne çıkar, banner'larda o kategori/markanın ürünlerini göster.
     "ids" için yalnız stokta ve görseli "var" olan ürünleri seç.
   - Kategori alanı (term, items[].term): "C#". Bağlantı (link): {"ref":"C#"} | {"ref":"B#"} | {"list":"<liste slug>"} | {"page":"iletisim"} ve isteğe bağlı "label".
   - İkon alanları yalnız şu adlardan: ${cat.icons.slice(0, 120).join(", ")}.
   - Görsel isteyen bileşenlere (hero-slider slaytları, banner, image-text) "imagePrompt" (İngilizce, ürün/sahne tarifi, yazı İÇERMEYEN) ekle; promo-banner görselsiz de olur (ürün fotoğrafları kaynaktan gelir).
4. Liste sayfaları ("lists": Çok Satanlar, Yeni Ürünler, Fırsatlar… — tür: ${PM_OPTIONS.listTypes.join("|")}), duyuru şeridi, footer "hakkımızda" özeti, uzun "about" (Hakkımızda sayfası, 2-4 paragraf HTML <p>) ve 6-10 soruluk SSS yaz.

GOOGLE MERCHANT KURALLARI (ihlal = hesap askısı):
- "en ucuz", "%100", "orijinal", "garanti", "7/24", "aynı gün kargo", "koşulsuz iade", sahte aciliyet ("son 2 gün"), uydurma müşteri sayısı, "resmi/yetkili satıcı" YAZMA.
- Kargo/hazırlık/iade rakamlarını METNE YAZMA; şu yer tutucuları kullan: {ucretsiz_kargo_esigi}, {hazirlik_gunu}, {iade_suresi}, {kargo_ucreti}. Örn. "{ucretsiz_kargo_esigi} ve üzeri siparişlerde kargo bedava".
- İndirim/kampanya vaadi yok (gerçek indirim verisi yok). Muadil ürünlerde OEM markasını öne çıkarma.
- Metinler ${input.language && input.language !== "tr" ? input.language : "Türkçe"}, doğal ve özgün; kataloğa uygun.

Yalnız JSON döndür:
{"preset":"…","storeName":"…","tagline":"…","colors":{"primary":"#…","secondary":"#…","text":"#…"},"radius":12,
 "header":"${PM_OPTIONS.header.join("|")}","card":"${PM_OPTIONS.card.join("|")}","archive":"${PM_OPTIONS.archive.join("|")}","footer":"${PM_OPTIONS.footer.join("|")}",
 "announcement":"…","footerAbout":"…","about":"<p>…</p>",
 "sections":[{"id":"hero","enabled":true,"items":[{"id":"h1","c":"promo-banner","v":"hero","p":{…alanlar…},"imagePrompt":"…"}]}],
 "lists":[{"slug":"cok-satanlar","title":"…","type":"best","text":"…"}],
 "faq":[{"q":"…","a":"…"}]}`;
  const user = [
    `NİŞ: ${input.niche}`,
    input.storeName ? `MAĞAZA ADI (değiştirme): ${input.storeName}` : "MAĞAZA ADI: nişe uygun, kısa ve akılda kalıcı bir ad öner (gerçek bir markayı taklit etme).",
    `MAĞAZA KURALLARI: hazırlık ${input.handlingDays ?? "?"} iş günü, iade ${input.returnDays ?? 14} gün${input.freeShippingMin ? `, ücretsiz kargo eşiği tanımlı` : ""} (rakamları yer tutucuyla yaz).`,
    "ŞABLONLAR:", ...cat.presets.map(presetSkeleton),
    "BİLEŞEN ALANLARI:", ...comps.map(componentSchema),
    digestText(digest),
  ].join("\n");
  return { system, user };
}

function parseJson(raw: string): Record<string, unknown> | null {
  const s = String(raw ?? "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; }
}

interface Ctx { digest: CatalogDigest; icons: Set<string>; cardVariants: string[]; lists: Set<string>; warn: ClaimWarning[]; handlingDays?: number; where: string }

function cleanLink(v: unknown, ctx: Ctx): PmLink | null {
  if (typeof v === "string") v = v.startsWith("/") ? { url: v } : { ref: v };
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const label = strip(o.label, 60);
  const ref = typeof o.ref === "string" ? o.ref.trim() : "";
  if (/^C\d+$/.test(ref)) return ctx.digest.categories.some((c) => c.ref === ref) ? { kind: "cat", key: ref, label } : null;
  if (/^B\d+$/.test(ref)) return ctx.digest.brands.some((b) => b.ref === ref) ? { kind: "brand", key: ref, label } : null;
  if (typeof o.list === "string" && o.list) return ctx.lists.has(slugify(o.list)) ? { kind: "list", key: slugify(o.list), label } : null;
  if (typeof o.page === "string" && o.page) return { kind: "page", key: slugify(o.page), label };
  if (typeof o.url === "string" && /^(\/|https:\/\/)/.test(o.url)) return { kind: "url", key: o.url.slice(0, 300), label };
  return null;
}

function cleanSource(v: unknown, ctx: Ctx): Record<string, unknown> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const type = PM_OPTIONS.sourceTypes.includes(o.type as never) ? String(o.type) : "best_selling";
  const limit = Math.max(1, Math.min(24, Math.round(Number(o.limit) || 10)));
  const orderby = PM_OPTIONS.orderby.includes(o.orderby as never) ? String(o.orderby) : undefined;
  const base = { limit, ...(orderby ? { orderby } : {}) };
  if (type === "category" || type === "brand") {
    const term = String(o.term ?? "");
    const ok = type === "category" ? ctx.digest.categories.some((c) => c.ref === term) : ctx.digest.brands.some((b) => b.ref === term);
    return ok ? { type, term, ...base } : { type: "best_selling", ...base };
  }
  if (type === "ids") {
    const known = new Set(ctx.digest.products.map((p) => p.ref));
    const ids = [...new Set((Array.isArray(o.ids) ? o.ids : []).map(String).filter((r) => known.has(r)))].slice(0, 24);
    return ids.length ? { type, ids, ...base } : { type: "best_selling", ...base };
  }
  return { type, ...base };
}

function cleanValue(f: PmField, v: unknown, ctx: Ctx): unknown {
  switch (f.type) {
    case "text": { const t = strip(v, 160); ctx.warn.push(...textClaims(ctx.where, t, ctx.handlingDays)); return t; }
    case "textarea": { const t = strip(v, 800); ctx.warn.push(...textClaims(ctx.where, t, ctx.handlingDays)); return t; }
    case "richtext": { const t = richtext(v); ctx.warn.push(...textClaims(ctx.where, t.replace(/<[^>]+>/g, " "), ctx.handlingDays)); return t; }
    case "number": { const n = Number(v); if (!Number.isFinite(n)) return undefined; return Math.max(f.min ?? -Infinity, Math.min(f.max ?? Infinity, Math.round(n))); }
    case "toggle": return typeof v === "boolean" ? v : undefined;
    case "select": { const opts = f.options === "@card_variants" ? ctx.cardVariants : optValues(f.options); return opts.includes(String(v)) ? String(v) : undefined; }
    case "color": return typeof v === "string" && HEX.test(v) ? v : undefined;
    case "icon": return typeof v === "string" && ctx.icons.has(v) ? v : "check";
    case "link": return cleanLink(v, ctx) ?? undefined;
    case "term": return typeof v === "string" && ctx.digest.categories.some((c) => c.ref === v) ? v : undefined;
    case "product_source": return cleanSource(v, ctx);
    case "repeater": {
      if (!Array.isArray(v)) return undefined;
      const rows = v.slice(0, f.max ?? 24).map((row) => {
        if (!row || typeof row !== "object") return null;
        const out: Record<string, unknown> = {};
        for (const sf of f.fields ?? []) {
          if (sf.type === "image") continue;
          const x = cleanValue(sf, (row as Record<string, unknown>)[sf.key], ctx);
          if (x !== undefined && x !== "") out[sf.key] = x;
        }
        const ip = strip((row as Record<string, unknown>).imagePrompt, 300);
        if (ip && (f.fields ?? []).some((sf) => sf.type === "image")) out._imagePrompt = ip;
        // Kategori öğesi başvurusu olmayan satır anlamsız (category-showcase items).
        if ((f.fields ?? []).some((sf) => sf.key === "term") && f.key === "items" && !out.term) return null;
        return Object.keys(out).length ? out : null;
      }).filter((r): r is Record<string, unknown> => !!r);
      return rows;
    }
    default: return undefined; // image vb.: AI yazmaz
  }
}

/**
 * AI yanıtını doğrula. Şablon bulunamazsa ilki; bilinmeyen bileşen/varyant atılır; alanlar şemaya göre temizlenir.
 * Dönen uyarılar: Merchant riskli ifadeler (kullanıcıya gösterilir, kurulumdan önce düzeltilir).
 */
export function parsePlan(raw: string, cat: PmCatalog, digest: CatalogDigest, input: PlanInput): { plan: PmPlan; warnings: ClaimWarning[]; dropped: string[] } {
  const j = parseJson(raw) ?? {};
  const preset = cat.presets.find((p) => p.id === j.preset) ?? cat.presets[0];
  const comps = new Map(cat.components.filter((c) => BUILDER_COMPONENTS.includes(c.id)).map((c) => [c.id, c]));
  const cardVariants = cat.components.find((c) => c.id === "product-card")?.variants ?? [...PM_OPTIONS.card];
  const warn: ClaimWarning[] = [];
  const dropped: string[] = [];
  const lists: PmList[] = (Array.isArray(j.lists) ? j.lists : []).map((l) => {
    const o = (l ?? {}) as Record<string, unknown>;
    const type = PM_OPTIONS.listTypes.includes(o.type as never) ? (o.type as PmList["type"]) : null;
    const slug = slugify(String(o.slug ?? o.title ?? ""));
    if (!type || !slug) return null;
    const title = strip(o.title, 60) || slug;
    const text = strip(o.text, 300);
    warn.push(...textClaims(`Liste: ${title}`, `${title} ${text}`, input.handlingDays));
    return { slug, title, type, text };
  }).filter((l): l is PmList => !!l).filter((l, i, a) => a.findIndex((x) => x.slug === l.slug) === i).slice(0, 10);
  const ctx: Ctx = { digest, icons: new Set(cat.icons), cardVariants, lists: new Set(lists.map((l) => l.slug)), warn, handlingDays: input.handlingDays, where: "" };

  const usedIds = new Set<string>();
  const uniq = (id: unknown, fb: string) => {
    let s = typeof id === "string" && ID.test(id) ? id : fb;
    for (let n = 2; usedIds.has(s); n++) s = `${fb}-${n}`;
    usedIds.add(s);
    return s;
  };
  const sections: PmSection[] = (Array.isArray(j.sections) ? j.sections : []).slice(0, 30).map((s, si) => {
    const so = (s ?? {}) as Record<string, unknown>;
    const id = uniq(so.id, `s${si + 1}`);
    const items: PmItem[] = (Array.isArray(so.items) ? so.items : []).slice(0, 12).map((it, ii) => {
      const io = (it ?? {}) as Record<string, unknown>;
      const comp = comps.get(String(io.c ?? ""));
      if (!comp || !comp.variants.includes(String(io.v ?? ""))) { dropped.push(`${id}/${String(io.c ?? "?")}:${String(io.v ?? "?")}`); return null; }
      const p: Record<string, unknown> = {};
      const raw = (io.p && typeof io.p === "object" ? io.p : {}) as Record<string, unknown>;
      for (const f of comp.fields) {
        ctx.where = `${comp.title} (${id})`;
        const x = cleanValue(f, raw[f.key], ctx);
        if (x !== undefined && x !== "") p[f.key] = x;
      }
      // Yeni mağazada marka logosu yok → marka şeridi "logolar" boş görünür; adlarla gösterilir.
      const v = comp.id === "brand-strip" && io.v === "logos" && comp.variants.includes("names") ? "names" : String(io.v);
      const item: PmItem = { id: typeof io.id === "string" && ID.test(io.id) ? io.id : `i${ii + 1}`, c: comp.id, v, p };
      const span = io.span && typeof io.span === "object" ? Object.fromEntries(Object.entries(io.span as Record<string, unknown>).filter(([k, n]) => ["lg", "md", "sm"].includes(k) && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 12)) as Record<string, number> : undefined;
      if (span && Object.keys(span).length) item.span = span;
      const ip = strip(io.imagePrompt, 300);
      if (ip && comp.fields.some((f) => f.type === "image")) item.imagePrompt = ip;
      return item;
    }).filter((x): x is PmItem => !!x);
    return { id, enabled: so.enabled !== false, items };
  }).filter((s) => s.items.length);

  const color = (v: unknown, fb: unknown) => (typeof v === "string" && HEX.test(v) ? v : typeof fb === "string" && HEX.test(fb) ? fb : "#1f2937");
  const ptok = ((preset?.settings as Record<string, Record<string, unknown>> | undefined)?.tokens ?? {}) as Record<string, unknown>;
  const jc = (j.colors && typeof j.colors === "object" ? j.colors : {}) as Record<string, unknown>;
  const pick = <T extends readonly string[]>(v: unknown, opts: T, fb: string) => (opts.includes(v as never) ? String(v) : fb);
  const txt = (where: string, v: unknown, max: number) => { const t = strip(v, max); warn.push(...textClaims(where, t, input.handlingDays)); return t; };
  const faq = (Array.isArray(j.faq) ? j.faq : []).slice(0, 30).map((q) => {
    const o = (q ?? {}) as Record<string, unknown>;
    const r = { q: strip(o.q, 200), a: richtext(o.a) };
    warn.push(...textClaims("SSS", `${r.q} ${r.a.replace(/<[^>]+>/g, " ")}`, input.handlingDays));
    return r;
  }).filter((q) => q.q && q.a);
  const about = richtext(j.about);
  warn.push(...textClaims("Hakkımızda", about.replace(/<[^>]+>/g, " "), input.handlingDays));

  const plan: PmPlan = {
    preset: preset?.id ?? "market",
    storeName: input.storeName?.trim() || txt("Mağaza adı", j.storeName, 60) || "Mağaza",
    tagline: txt("Slogan", j.tagline, 120),
    colors: { primary: color(jc.primary, ptok.primary), secondary: color(jc.secondary, ptok.secondary), text: color(jc.text, ptok.text) },
    radius: Math.max(0, Math.min(24, Math.round(Number(j.radius ?? ptok.radius ?? 10)) || 10)),
    header: pick(j.header, PM_OPTIONS.header, "search-center"),
    card: pick(j.card, cardVariants, "shadow"),
    archive: pick(j.archive, PM_OPTIONS.archive, "sidebar-left"),
    footer: pick(j.footer, PM_OPTIONS.footer, "columns"),
    announcement: txt("Duyuru şeridi", j.announcement, 160),
    footerAbout: txt("Footer hakkımızda", j.footerAbout, 400),
    about, sections, lists, faq,
  };
  return { plan, warnings: warn, dropped };
}

/**
 * Hızlı Demo (AI'sız): şablonun anasayfası olduğu gibi plana çevrilir. Alanlar şablondaki gibi kalır (yer tutucuları —
 * "@cat1", "@topcats:N", "@page:" — kurulumda tema çözer); renk/varyant/liste şablon ayarlarından.
 */
export function presetPlan(cat: PmCatalog, presetId: string, storeName: string, tagline = ""): PmPlan {
  const preset = cat.presets.find((p) => p.id === presetId) ?? cat.presets[0];
  const st = (preset?.settings ?? {}) as Record<string, Record<string, unknown>>;
  const tok = (st.tokens ?? {}) as Record<string, unknown>;
  const v = (k: string, opts: readonly string[], fb: string) => { const x = (st[k] as Record<string, unknown> | undefined)?.variant; return opts.includes(x as never) ? String(x) : fb; };
  const hex = (x: unknown, fb: string) => (typeof x === "string" && HEX.test(x) ? x : fb);
  const lists = (((st.archive as Record<string, unknown> | undefined)?.lists ?? []) as Record<string, unknown>[])
    .filter((l) => PM_OPTIONS.listTypes.includes(l.type as never) && typeof l.slug === "string")
    .map((l) => ({ slug: String(l.slug), title: String(l.title ?? l.slug), type: l.type as PmList["type"], text: String(l.text ?? "") }));
  return {
    preset: preset?.id ?? "market", storeName, tagline,
    colors: { primary: hex(tok.primary, "#1f2937"), secondary: hex(tok.secondary, "#64748b"), text: hex(tok.text, "#111827") },
    radius: Math.max(0, Math.min(24, Math.round(Number(tok.radius ?? 10)) || 10)),
    header: v("header", PM_OPTIONS.header, "search-center"), card: v("card", PM_OPTIONS.card, "shadow"),
    archive: v("archive", PM_OPTIONS.archive, "sidebar-left"), footer: v("footer", PM_OPTIONS.footer, "columns"),
    announcement: "{ucretsiz_kargo_esigi} ve üzeri siparişlerde kargo bedava", footerAbout: "", about: "",
    sections: (preset?.layouts.home?.sections ?? []).map((s) => ({ id: s.id, enabled: true, ...(s.settings ? { settings: s.settings } : {}), items: s.items.map((i) => ({ id: i.id, c: i.c, v: i.v, p: { ...(i.p ?? {}) }, ...(i.span ? { span: i.span } : {}) })) })),
    lists, faq: [],
  };
}
