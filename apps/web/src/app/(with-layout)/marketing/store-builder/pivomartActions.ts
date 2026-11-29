"use server";
// AI Mağaza Kurucu (Pivomart) — sunucu eylemleri. Akış: seçim → katalog analizi (özet + kategori ağacı) → AI plan (şablon +
// tüm bileşen içerikleri) → içerik (kategori/marka/sayfa açıklama + SEO) → görseller → kurulum fazları (her biri ayrı istek,
// tekrar-güvenli; durum channels.settings.pmStoreBlueprint) → önizleme (bakım modu, süreli bağlantı) → "Mağazayı aç".
// Elementor/velocity-theme YOK: site yalnız WooCommerce + Pivomart ile kurulur; tasarım temanın paketiyle (POST /pivomart/apply).
import {
  getChannelCredentials, setChannelSettings, listChannelsPage, getBrandCategoryFacets, listStoreBuilderCards, countStoreBuilderCards,
  listMscsByIdsOrSkus, getActiveAiConfigForTenant, logAuditEvents, compatAnchorsAmong, listPlatformFeeds, listChannelPublications, type StoreBuilderSelection,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { vstRequest, wooRequest, getVstStatus } from "@/lib/woo/client";
import { generateText } from "@/lib/ai/generate";
import { suggestCategoryTree } from "@/lib/ai/categoryTree";
import { generateLegalPages } from "@/lib/ai/legalContent";
import { buildCorporatePages } from "@/lib/storefront/legalPages";
import { storeFacts, merchantChecklist, type ChecklistItem, type ClaimWarning } from "@/lib/storefront/merchantFacts";
import { pivomartZipUrl, PIVOMART_THEME_SLUG, PIVOMART_THEME_VERSION } from "@/lib/storefront/theme";
import { publicZipSha256 } from "@/lib/storefront/zipHash";
import { ensureWooCategoryTree, wooBrands, wooSetTermDescription, wooTermSlugs } from "@/lib/storefront/wooTerms";
import type { StoreBlueprint, CategoryTree } from "@/lib/storefront/types";
import { buildDigest, type CatalogDigest } from "@/lib/storefront/pivomart/digest";
import { buildPlanPrompt, parsePlan, presetPlan, type PmCatalog, type PmField } from "@/lib/storefront/pivomart/plan";
import { composePackage } from "@/lib/storefront/pivomart/compose";
import { matchTreeNode } from "@/lib/storefront/pivomart/strayCats";
import { buildPageMetaPrompt, buildTermContentPrompt, parsePageMeta, parseTermContent } from "@/lib/storefront/pivomart/content";
import { emptyBuildState, type PmBlueprint, type PmBuildState, type PmPhase } from "@/lib/storefront/pivomart/types";
import catalogJson from "@/lib/storefront/pivomart/catalog.generated.json";
import { pushCompatAnchors } from "@/lib/compat/push";
import { createPlatformFeedAction } from "../../tools/platform-feeds/actions";
import { applyFixes, buildFixPrompt, collectRisky, parseFixes } from "@/lib/storefront/pivomart/merchantFix";
import { ensureSiteLatest } from "./actions";
import { bulkPublishManual } from "../../msc/actions";
import { generateAiBlogImage } from "../../channels/[id]/blogActions";

const CATALOG = catalogJson as unknown as PmCatalog;
/** Kurucu için gereken en düşük sürümler (paket/presets/preview uçları). */
const MIN_PLUGIN = "0.69.0";
const PRODUCT_CHUNK = 60;
const IMAGE_LIMIT = 8;

type Step = { step: string; ok: boolean; detail?: string };
const cmpVer = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); } return 0; };

/** Eski kurucunun yasal sayfa / Merchant yardımcıları StoreBlueprint bekler — Pivomart yapılandırmasından uyarlanır. */
function legacy(bp: PmBlueprint): StoreBlueprint {
  return {
    design: { accent: bp.plan?.colors.primary ?? "#111111", primary: bp.plan?.colors.primary ?? "#111111", bg: "#ffffff", text: bp.plan?.colors.text ?? "#111111", headingFont: "Inter", bodyFont: "Inter", template: "modern" },
    plan: {
      storeName: bp.plan?.storeName ?? bp.storeName ?? "", tagline: bp.plan?.tagline ?? "", niche: bp.niche,
      hero: { heading: "", sub: "", ctaText: "", ctaUrl: "/magaza" }, usps: [], productBlocks: [],
      about: { heading: "Hakkımızda", body: bp.plan?.about ?? "" }, cta: { heading: "", text: "", ctaText: "", ctaUrl: "/magaza" },
      faq: bp.plan?.faq,
    },
    company: bp.company,
    productSelection: { categories: bp.selection.categories, brands: bp.selection.brands, keywords: [], targetCount: bp.selection.targetCount },
    wc: {
      currency: bp.rules.currency || "TRY", taxIncluded: bp.rules.taxIncluded, flatShipping: bp.rules.flatShipping, freeShippingMin: bp.rules.freeShippingMin,
      comingSoon: false, language: bp.rules.language, productsPerPage: bp.rules.productsPerPage,
      handlingDays: bp.rules.handlingDays, transitDays: bp.rules.transitDays, returnDays: bp.rules.returnDays, returnShippingPayer: bp.rules.returnShippingPayer,
    },
    language: bp.language,
  } as StoreBlueprint;
}

async function ctx(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) throw new Error("Oturum yok.");
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred || cred.type !== "woocommerce") throw new Error("WooCommerce sitesi bulunamadı.");
  if (cred.authMethod !== "app_password") throw new Error("Kurulum için sitede Application Password gerekir (Site > Bağlantı).");
  return { tid, cred };
}

const sel = (s: PmBlueprint["selection"], limit?: number): StoreBuilderSelection => ({ brands: s.brands, categories: s.categories, ids: s.ids, priceMin: s.priceMin, priceMax: s.priceMax, inStock: s.inStock, limit: limit ?? s.targetCount });

// ───────────────────────── Katalog (tema) ─────────────────────────

/** Sihirbaz: şablon listesi + bileşen başlık/alanları (form üretimi) — katalog temadan üretilir, istemciye gömülmez. */
export async function pmCatalogMeta(): Promise<{ version: string; presets: { id: string; title: string; text: string }[]; components: { id: string; title: string; variants: string[]; fields: PmField[] }[]; icons: string[] }> {
  return {
    version: CATALOG.version ?? "",
    presets: CATALOG.presets.map((p) => ({ id: p.id, title: p.title, text: p.text })),
    components: CATALOG.components.map((c) => ({ id: c.id, title: c.title, variants: c.variants, fields: c.fields })),
    icons: CATALOG.icons,
  };
}

/** Hızlı Demo: AI'sız şablon planı. */
export async function pmPresetPlan(presetId: string, storeName: string, tagline?: string): Promise<PmBlueprint["plan"]> {
  return presetPlan(CATALOG, presetId, storeName, tagline);
}

// ───────────────────────── Seçim ─────────────────────────

/** Seçim ekranı: havuzdaki marka/kategori listeleri. */
export async function pmFacets(): Promise<{ brands: string[]; categories: string[] }> {
  const tid = await currentTenantId();
  if (!tid) return { brands: [], categories: [] };
  const f = await getBrandCategoryFacets(tid);
  return { brands: f.brands, categories: f.categories };
}

export async function pmCountSelection(s: PmBlueprint["selection"]): Promise<{ total: number; inStock: number; withImage: number }> {
  const tid = await currentTenantId();
  if (!tid) return { total: 0, inStock: 0, withImage: 0 };
  return countStoreBuilderCards(tid, sel(s, 5000));
}

/** Katalog analizi: seçime uyan kartlar (hedef adede kadar) + kategori ağacı önerisi + özet. */
export async function pmAnalyze(bp: PmBlueprint): Promise<{ ok: boolean; error?: string; cardIds?: string[]; tree?: CategoryTree; digest?: CatalogDigest }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const cards = await listStoreBuilderCards(tid, sel(bp.selection));
  if (!cards.length) return { ok: false, error: "Seçime uyan ürün yok. Marka, kategori ya da ürün seçin." };
  const tree = bp.tree?.nodes.length ? bp.tree : await suggestCategoryTree(tid, { products: cards.map((c) => ({ id: c.id, name: c.name, category: c.category ?? undefined })), language: bp.language }).catch(() => undefined);
  const digest = buildDigest(cards, { tree });
  return { ok: true, cardIds: cards.map((c) => c.id), tree, digest };
}

// ───────────────────────── Plan + içerik + görsel ─────────────────────────

async function ai(tid: string, system: string, user: string, maxTokens: number): Promise<string> {
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) throw new Error("Yapay zeka bağlantısı yok. Ayarlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın.");
  return generateText({ ...cfg, tenantId: tid }, system, user, maxTokens, { feature: "store-builder", json: true });
}

/**
 * Google Merchant otomatik düzeltme: nesnedeki riskli metinler AI'a bağlamıyla yeniden yazdırılır; kalanlar kuralla temizlenir.
 * Nesne yerinde değişir; dönen = düzeltilen metin sayısı. AI yoksa/yanıt bozuksa yalnız kural temizliği.
 */
async function autoFix(tid: string, obj: unknown, ctx: { storeName: string; niche: string; handlingDays?: number }): Promise<number> {
  const items = collectRisky(obj, ctx.handlingDays).slice(0, 80);
  if (!items.length) return 0;
  let fixes = new Map<number, string>();
  try {
    const { system, user } = buildFixPrompt(items, ctx);
    fixes = parseFixes(await ai(tid, system, user, 5000), items.length);
  } catch { /* kural temizliği yeter */ }
  return applyFixes(obj, items, fixes, ctx.handlingDays);
}

/** Kurulumdan hemen önce plan + içerikteki riskli ifadeleri düzeltir (kullanıcı elle riskli metin yazmış olabilir). */
export async function pmMerchantFix(bp: PmBlueprint): Promise<{ ok: boolean; fixed: number; bp: PmBlueprint }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, fixed: 0, bp };
  const out = JSON.parse(JSON.stringify(bp)) as PmBlueprint;
  const ctx = { storeName: out.plan?.storeName ?? out.storeName ?? "", niche: out.niche, handlingDays: out.rules.handlingDays };
  const fixed = (out.plan ? await autoFix(tid, out.plan, ctx) : 0) + (out.content ? await autoFix(tid, out.content, ctx) : 0);
  out.warnings = [];
  return { ok: true, fixed, bp: out };
}

/** Logo / mobil logo / site simgesi: AI ile 3 seçenek (sitenin medya kütüphanesine yüklenir). */
export async function pmAiLogo(channelId: string, kind: "logo" | "logo_mobile" | "icon", ctx: { storeName: string; niche: string; color?: string }): Promise<{ ok: boolean; error?: string; images?: { mediaId: number; url: string }[] }> {
  const name = ctx.storeName.trim() || "Store";
  const base = kind === "icon"
    ? `Square app icon / favicon for an online store named "${name}" (${ctx.niche}). A single bold simple symbol, flat vector style, centered, solid ${ctx.color ?? "brand"} color on white background, no text, no letters.`
    : kind === "logo_mobile"
      ? `Compact horizontal logo for mobile header of an online store named "${name}" (${ctx.niche}). Small simple icon + the exact word "${name}" in clean bold sans-serif, flat vector, ${ctx.color ?? "brand"} color, plain white background, generous padding, wide aspect ratio.`
      : `Professional horizontal wordmark logo for an online store named "${name}" (${ctx.niche}). Simple icon on the left + the exact text "${name}" in a modern clean sans-serif, flat vector, ${ctx.color ?? "brand"} color, plain white background, wide 4:1 aspect ratio, no tagline, no mockup.`;
  const styles = ["minimal geometric", "friendly rounded", "elegant premium"];
  const res = await Promise.all(styles.map((st) => generateAiBlogImage(channelId, `${base} Style: ${st}.`).catch(() => null)));
  const images = res.filter((r): r is NonNullable<typeof r> => !!r?.ok && !!r.mediaId && !!r.sourceUrl).map((r) => ({ mediaId: r.mediaId!, url: r.sourceUrl! }));
  return images.length ? { ok: true, images } : { ok: false, error: res.find((r) => r && !r.ok)?.error ?? "Görsel üretilemedi (Entegrasyonlar > görsel modeli?)." };
}

/** AI mağaza planı: şablon + renk + tüm bileşen içerikleri + listeler + SSS + hakkımızda. */
export async function pmPlan(bp: PmBlueprint): Promise<{ ok: boolean; error?: string; plan?: PmBlueprint["plan"]; warnings?: ClaimWarning[]; dropped?: string[]; fixed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!bp.digest) return { ok: false, error: "Önce katalog analizini çalıştırın." };
  const input = { niche: bp.niche, storeName: bp.storeName, language: bp.language, handlingDays: bp.rules.handlingDays, returnDays: bp.rules.returnDays, freeShippingMin: Number(bp.rules.freeShippingMin) || null };
  try {
    const { system, user } = buildPlanPrompt(CATALOG, bp.digest, input);
    const raw = await ai(tid, system, user, 12000);
    const r = parsePlan(raw, CATALOG, bp.digest, input);
    if (!r.plan.sections.length) return { ok: false, error: "Yapay zeka geçerli bir ana sayfa üretemedi; tekrar deneyin." };
    const fixed = await autoFix(tid, r.plan, { storeName: r.plan.storeName, niche: bp.niche, handlingDays: bp.rules.handlingDays });
    return { ok: true, plan: r.plan, warnings: [], dropped: r.dropped, fixed };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kategori + marka açıklamaları ve sayfa meta bilgileri (12'şerli paralel çağrılar). */
export async function pmContent(bp: PmBlueprint, pages: { slug: string; title: string }[]): Promise<{ ok: boolean; error?: string; content?: PmBlueprint["content"]; warnings?: ClaimWarning[]; fixed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!bp.digest || !bp.plan) return { ok: false, error: "Önce mağaza planını oluşturun." };
  const name = bp.plan.storeName;
  const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  const warnings: ClaimWarning[] = [];
  try {
    const term = async (kind: "category" | "brand", refs: string[]) => (await Promise.all(chunks(refs, 12).map(async (part) => {
      const { system, user } = buildTermContentPrompt(kind, part, bp.digest!, { niche: bp.niche, storeName: name, language: bp.language });
      const r = parseTermContent(await ai(tid, system, user, 6000), part, bp.rules.handlingDays);
      warnings.push(...r.warnings);
      return r.items;
    }))).flat();
    const pageList = [{ slug: "", title: name, summary: bp.plan.tagline }, ...bp.plan.lists.map((l) => ({ slug: l.slug, title: l.title, summary: l.text })), ...pages];
    const [categories, brands, meta] = await Promise.all([
      term("category", bp.digest.categories.map((c) => c.ref)),
      term("brand", bp.digest.brands.filter((b) => b.count >= 2).slice(0, 36).map((b) => b.ref)),
      (async () => {
        const { system, user } = buildPageMetaPrompt(pageList, { niche: bp.niche, storeName: name, tagline: bp.plan!.tagline, language: bp.language });
        const r = parsePageMeta(await ai(tid, system, user, 5000), pageList.map((p) => p.slug), bp.rules.handlingDays);
        warnings.push(...r.warnings);
        return r.pages;
      })(),
    ]);
    const content = { categories, brands, pages: meta };
    const fixed = warnings.length ? await autoFix(tid, content, { storeName: name, niche: bp.niche, handlingDays: bp.rules.handlingDays }) : 0;
    return { ok: true, content, warnings: [], fixed };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bileşen görselleri (imagePrompt'u olan öğeler/satırlar) → sitenin medya kütüphanesine AI görseli. */
export async function pmImages(channelId: string, bp: PmBlueprint, onlyKeys?: string[]): Promise<{ ok: boolean; error?: string; images?: Record<string, number>; failed?: string[] }> {
  if (!bp.plan) return { ok: false, error: "Önce mağaza planını oluşturun." };
  const jobs: { key: string; prompt: string }[] = [];
  for (const s of bp.plan.sections.filter((x) => x.enabled)) {
    for (const it of s.items) {
      if (it.imagePrompt) jobs.push({ key: `${s.id}/${it.id}`, prompt: it.imagePrompt });
      for (const v of Object.values(it.p)) {
        if (Array.isArray(v)) v.forEach((row, i) => { const p = (row as Record<string, unknown>)?._imagePrompt; if (typeof p === "string" && p) jobs.push({ key: `${s.id}/${it.id}/${i}`, prompt: p }); });
      }
    }
  }
  const todo = jobs.filter((j) => (onlyKeys ? onlyKeys.includes(j.key) : !bp.images[j.key])).slice(0, IMAGE_LIMIT);
  const style = `Wide e-commerce banner photo for a "${bp.niche}" store. Photorealistic, clean composition, soft natural light, empty space on one side for text. NO text, NO letters, NO logos, NO watermarks.`;
  const out: Record<string, number> = {};
  const failed: string[] = [];
  for (let i = 0; i < todo.length; i += 3) {
    await Promise.all(todo.slice(i, i + 3).map(async (j) => {
      const r = await generateAiBlogImage(channelId, `${j.prompt}. ${style}`).catch(() => null);
      if (r?.ok && r.mediaId) out[j.key] = r.mediaId; else failed.push(j.key);
    }));
  }
  return { ok: true, images: out, failed };
}

// ───────────────────────── Kayıt ─────────────────────────

export async function pmSaveBlueprint(channelId: string, bp: PmBlueprint): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  const clean: PmBlueprint = { ...bp, smtp: bp.smtp ? { ...bp.smtp, pass: "" } : undefined };
  await setChannelSettings(tid, channelId, { pmStoreBlueprint: clean, pmStoreBlueprintAt: new Date().toISOString() });
  return { ok: true };
}

export async function pmLoadBlueprint(channelId: string): Promise<{ ok: boolean; blueprint?: PmBlueprint; savedAt?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200, kind: "site" });
  const ch = rows.find((r) => r.id === channelId);
  const bp = ch?.settings?.pmStoreBlueprint as PmBlueprint | undefined;
  return { ok: !!bp, blueprint: bp, savedAt: ch?.settings?.pmStoreBlueprintAt as string | undefined };
}

/** Kurulum öncesi Merchant listesi (işletme kimliği zorunlu). */
export async function pmChecklist(bp: PmBlueprint, storeUrl?: string): Promise<ChecklistItem[]> {
  return merchantChecklist(legacy(bp), storeUrl);
}

// ───────────────────────── Kurulum fazları ─────────────────────────

/** Sitede kayıtlı kurulum durumu + tarayıcıdaki durum (ikisinin birleşimi; kimlik/slug/sayfa/biten fazlar kaybolmaz). */
async function mergedBuild(channelId: string, inB: PmBuildState | undefined): Promise<PmBuildState> {
  const saved = (await pmLoadBlueprint(channelId).catch(() => null))?.blueprint?.build;
  const a = { ...emptyBuildState(), ...(saved ?? {}) }, b = { ...emptyBuildState(), ...(inB ?? {}) };
  const pages = new Map([...a.pages, ...b.pages].map((p) => [p.slug, p]));
  return {
    ...a, ...b,
    done: { ...a.done, ...b.done },
    catSlug: { ...a.catSlug, ...b.catSlug }, catId: { ...a.catId, ...b.catId },
    brandSlug: { ...a.brandSlug, ...b.brandSlug }, brandId: { ...a.brandId, ...b.brandId },
    pages: [...pages.values()],
    productOffset: Math.max(a.productOffset ?? 0, b.productOffset ?? 0),
  };
}

/** Tek faz. Dönen `bp` güncellenmiş durumdur (UI saklar ve sonraki fazı onunla çağırır); `more` = aynı faz devam ediyor. */
export async function pmBuildPhase(channelId: string, bpIn: PmBlueprint, phase: PmPhase): Promise<{ ok: boolean; steps: Step[]; bp: PmBlueprint; more?: boolean; error?: string }> {
  const steps: Step[] = [];
  // Tarayıcıdan gelen nesne derin kopyalanır: sunucu eylemi argümanlarının iç nesnelerine yapılan eklemeler (done[faz],
  // catSlug[ref]…) kayboluyordu → adımlar "tamam" görünmüyor, kategori kimlikleri saklanmıyordu. Kurulum durumu ayrıca
  // sitede kayıtlı olanla birleştirilir (tek doğru kaynak sunucu; yarıda kopan istekte tarayıcı eski durumda kalsa da).
  const bp = JSON.parse(JSON.stringify(bpIn)) as PmBlueprint;
  bp.build = await mergedBuild(channelId, bp.build);
  const st = bp.build;
  let more = false;
  const step = async (label: string, fn: () => Promise<string | void>) => {
    try { const d = await fn(); steps.push({ step: label, ok: true, ...(d ? { detail: d } : {}) }); return true; }
    catch (e) { steps.push({ step: label, ok: false, detail: (e as Error).message.slice(0, 400) }); return false; }
  };
  try {
    const { tid, cred } = await ctx(channelId);
    // Yalnız e-ticaret kurulumu türe bakar: Önizle / Siteyi aç (pmPreview / pmOpenStore) affiliate sihirbazı da kullanır.
    if (cred.purpose === "affiliate") throw new Error("Bu site bir affiliate sitesi; e-ticaret mağazası kurulamaz.");
    const vst = async (path: string, body?: unknown, method = "POST", timeout = 120_000) => {
      const r = await vstRequest(cred, path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeout) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`HTTP ${r.status}${(j as { message?: string }).message ? `: ${(j as { message?: string }).message}` : ""}`);
      return j as Record<string, unknown>;
    };
    const plan = bp.plan;
    if (!plan && phase !== "provision" && phase !== "store") throw new Error("Önce mağaza planını oluşturun.");
    const siteCats = async () => {
      const out: { id: number; name: string; count: number }[] = [];
      for (let page = 1; page <= 10; page++) {
        const r = await wooRequest(cred, `/products/categories?per_page=100&page=${page}&hide_empty=false`).catch(() => null);
        const rows = r?.ok ? ((await r.json().catch(() => [])) as { id: number; name: string; count: number }[]) : [];
        out.push(...rows);
        if (rows.length < 100) break;
      }
      return out;
    };
    // Seçim DIŞINDA kalıp sitede yayında olan ürünler (önceki tur / elle yayın) PivoXML yoluyla ("A,B,C") düz kategoride
    // kalabiliyordu → kategori yolunun son adıyla ağaçtaki düğüme taşınır; eşleşmeyene dokunulmaz (raporlanır).
    const moveStray = async () => {
      const own = new Set((bp.cardIds ?? []).slice(0, bp.selection.targetCount));
      const keyToRef = new Map((bp.digest?.categories ?? []).map((c) => [c.key, c.ref]));
      const { rows } = await listChannelPublications(tid, channelId, { status: "published" }, 0, 2000);
      const stray = rows.filter((r) => !own.has(r.mscId));
      const catIdByMsc: Record<string, number> = {};
      const oldNames = new Set<string>();
      for (const r of stray) {
        const key = matchTreeNode(r.category ?? "", bp.tree?.nodes ?? []);
        const ref = key ? keyToRef.get(key) : undefined;
        if (ref && st.catId[ref]) { catIdByMsc[r.mscId] = st.catId[ref]; if (r.category) oldNames.add(r.category.trim()); }
      }
      // Tek istekte en çok bir parti (nginx 300 sn); kalan varsa adım tekrar çalıştırılınca devam eder.
      const ids = Object.keys(catIdByMsc);
      const part = ids.slice(0, PRODUCT_CHUNK);
      let moved = 0;
      if (part.length) {
        const r = await bulkPublishManual(part, channelId, catIdByMsc);
        if (!r.ok) throw new Error(r.error ?? "taşınamadı");
        moved = r.published;
      }
      return { stray: stray.length, moved, left: ids.length - part.length, unmatched: stray.length - ids.length, oldNames };
    };
    // PivoXML kategori YOLU adıyla açılmış ("A,B,C") ya da taşınan ürünlerin eski düz adını taşıyan, ağaçta OLMAYAN ve artık
    // boş kategoriler silinir.
    const cleanFlat = async (oldNames: Set<string>) => {
      const treeIds = new Set(Object.values(st.catId));
      const flat = (await siteCats()).filter((c) => c.count === 0 && !treeIds.has(c.id) && (c.name.includes(",") || oldNames.has(c.name.replace(/&amp;/g, "&").trim())));
      for (const c of flat) await wooRequest(cred, `/products/categories/${c.id}?force=true`, { method: "DELETE" }).catch(() => null);
      return flat.length;
    };
    const fixStray = async () => {
      const m = await moveStray();
      const n = await cleanFlat(m.oldNames);
      const parts = [m.moved ? `seçim dışındaki ${m.moved} ürün ağaçtaki kategorisine taşındı` : "", n ? `${n} düz kategori silindi` : "",
        m.left ? `${m.left} ürün kaldı, adımı tekrar çalıştırın` : "",
        m.unmatched ? `${m.unmatched} ürünün kategorisi ağaçta yok (Site > Ürünler'den elle seçin)` : ""].filter(Boolean);
      return parts.join(" · ") || "yok";
    };

    if (phase === "provision") {
      await step("Velocity eklentisi güncel", async () => {
        const r = await ensureSiteLatest(channelId);
        if (!r.ok) throw new Error(r.error ?? "güncellenemedi");
        return r.plugin ? `v${r.plugin}` : "güncel";
      });
      await step("WooCommerce + Pivomart kuruldu ve etkinleştirildi", async () => {
        const zip = pivomartZipUrl();
        if (!zip) throw new Error("Panel adresi https değil; Pivomart paketi indirilemez.");
        const sha = await publicZipSha256(`pivomart-${PIVOMART_THEME_VERSION}.zip`);
        const r = await vst("/provision", { plugins: ["woocommerce"], skip_proelements: true, theme: PIVOMART_THEME_SLUG, theme_zip: zip, theme_version: PIVOMART_THEME_VERSION, theme_sha256: sha ?? undefined, switch_theme: true }, "POST", 280_000);
        if (r.ok === false) throw new Error(Object.values((r.errors ?? {}) as Record<string, string>).join("; ") || "kurulum başarısız");
        return `Pivomart ${PIVOMART_THEME_VERSION}`;
      });
      await step("Sürüm denetimi", async () => {
        const s = await getVstStatus(cred);
        if (!s.version || cmpVer(s.version, MIN_PLUGIN) < 0) throw new Error(`Velocity eklentisi v${s.version ?? "?"} — kurucu ≥${MIN_PLUGIN} ister (Uzaktan Güncelle).`);
        if (!s.pivomart?.active) throw new Error("Pivomart etkinleşmedi.");
        return `eklenti v${s.version}, Pivomart v${s.pivomart.version}`;
      });
      await step("Bakım modu açıldı (ziyaretçiler kurulumu görmez)", async () => {
        await vst("/pivomart/settings", { values: { "maintenance.enabled": true, "maintenance.title": "Mağazamız hazırlanıyor", "maintenance.contact": true } }, "PUT");
      });
    }

    if (phase === "store") {
      const c = bp.company, w = bp.rules;
      await step("Para birimi, vergi, kargo bölgesi, satıcı bilgileri", async () => {
        await vst("/store-setup", {
          tr_defaults: true, currency: w.currency || "TRY", calc_taxes: true, prices_include_tax: w.taxIncluded,
          address: c.address ?? "", city: c.city ?? "", coming_soon: false,
          ...(w.language ? { language: w.language } : {}), ...(w.productsPerPage ? { products_per_page: w.productsPerPage } : {}),
          shipping: { flat_cost: w.flatShipping ?? "", free_min: w.freeShippingMin ?? "" },
          footer: { about: plan?.footerAbout ?? "", address: c.address ?? "", copyright: "", email: c.email ?? "", phones: c.phone ? [c.phone] : [], social: [], hours: bp.extra.hours ?? "" },
          header: { sticky: true, show_search: true, show_compare: false, cats_label: "Tüm Kategoriler", search_placeholder: "Ürünleri ara" },
          seller: {
            unvan: c.legalName ?? "", adres: [c.address, c.city].filter(Boolean).join(" / "), telefon: c.phone ?? "", eposta: c.email ?? "",
            mersis: c.mersis ?? "", vergi_dairesi: c.taxOffice ?? "", vergi_no: c.taxNumber ?? "", cagri_merkezi: c.callCenter || c.phone || "", iade_kargo: c.returnCargo ?? "",
          },
          logo_media_id: 0, favicon_media_id: 0,
          ...(bp.bank?.some((b) => b.iban.trim()) ? { bacs: { accounts: bp.bank.filter((b) => b.iban.trim()) } } : {}),
        }, "POST", 180_000);
      });
      // Ürün SEO başlık/açıklamaları yayında temanın dahili SEO anahtarlarına yazılsın (kurucu SEO eklentisi kurmaz).
      await step("SEO: Pivomart dahili SEO seçildi", async () => {
        const s = await getVstStatus(cred);
        if (!s.pivomart?.active) return "Pivomart etkin değil, atlandı";
        await setChannelSettings(tid, channelId, { seo: { plugin: "pivomart" } });
      });
      if (bp.smtp?.enabled) await step("E-posta (SMTP)", async () => { await vst("/smtp", bp.smtp); });
    }

    if (phase === "terms") {
      if (!bp.tree?.nodes.length || !bp.digest) throw new Error("Kategori ağacı yok; katalog analizini yeniden çalıştırın.");
      let created = new Map<string, { id: number; name: string }>();
      await step("Kategori ağacı oluşturuldu", async () => {
        created = await ensureWooCategoryTree(cred, bp.tree!);
        const slugs = await wooTermSlugs(cred, "/products/categories", [...created.values()].map((x) => x.id));
        for (const c of bp.digest!.categories) {
          const t = created.get(c.key);
          if (t && slugs.get(t.id)) { st.catId[c.ref] = t.id; st.catSlug[c.ref] = slugs.get(t.id)!; }
        }
        const n = Object.keys(st.catSlug).length;
        if (!n) throw new Error("Sitede kategori oluşturulamadı (WooCommerce REST /products/categories yanıt vermedi)");
        return `${n}/${bp.digest!.categories.length} kategori`;
      });
      const content = bp.content?.categories ?? [];
      if (content.length) {
        await step("Kategori açıklamaları + SEO", async () => {
          let n = 0;
          for (let i = 0; i < content.length; i += 5) {
            await Promise.all(content.slice(i, i + 5).map(async (tc) => {
              const id = st.catId[tc.ref];
              if (!id) return;
              if (tc.description) await wooSetTermDescription(cred, "/products/categories", id, tc.description);
              await vst("/seo-meta", { type: "term", id, seo: { title: tc.seoTitle, description: tc.seoDesc, focus: tc.focus } }).catch(() => null);
              n++;
            }));
          }
          return `${n} kategori`;
        });
      }
    }

    if (phase === "products") {
      // Kategori ağacı kurulmadan yayın YOK: aksi halde ürünler PivoXML'deki "A,B,C" yoluyla tek düz kategoriye düşüyordu.
      if (!Object.keys(st.catId).length) throw new Error("Önce \"Kategoriler\" adımı tamamlanmalı (sitede kategori ağacı yok).");
      const ids = (bp.cardIds ?? []).slice(0, bp.selection.targetCount);
      // Faz baştan çalıştırılıyorsa (önceki tur bitmiş ama faz tamam sayılmamış) ürünler yeniden gönderilir → kategoriler düzelir.
      if (!st.done.products?.ok && (st.productOffset ?? 0) >= ids.length) st.productOffset = 0;
      const from = st.productOffset ?? 0;
      const part = ids.slice(from, from + PRODUCT_CHUNK);
      const catIdByMsc: Record<string, number> = {};
      const keyToRef = new Map((bp.digest?.categories ?? []).map((c) => [c.key, c.ref]));
      for (const id of part) { const ref = keyToRef.get(bp.tree?.assign[id] ?? ""); if (ref && st.catId[ref]) catIdByMsc[id] = st.catId[ref]; }
      await step(`Ürünler yayınlanıyor (${Math.min(from + part.length, ids.length)}/${ids.length})`, async () => {
        if (!part.length) return "yayınlanacak ürün kalmadı";
        const r = await bulkPublishManual(part, channelId, catIdByMsc);
        if (!r.ok) throw new Error(r.error ?? "yayınlanamadı");
        st.published = (st.published ?? 0) + r.published; st.failed = (st.failed ?? 0) + r.failed;
        return `${r.published} yayınlandı${r.failed ? `, ${r.failed} başarısız (${r.failures?.[0]?.reason ?? ""})` : ""}`;
      });
      st.productOffset = from + part.length;
      more = st.productOffset < ids.length;
      if (!more) {
        await step("Yanlış oluşmuş düz kategoriler temizlendi", fixStray);
      }
    }

    if (phase === "brands") {
      await step("Marka terimleri eşlendi", async () => {
        const map = await wooBrands(cred);
        for (const b of bp.digest?.brands ?? []) {
          const t = map.get(b.name.toLocaleLowerCase("tr-TR"));
          if (t) { st.brandId[b.ref] = t.id; st.brandSlug[b.ref] = t.slug; }
        }
        return `${Object.keys(st.brandSlug).length} marka`;
      });
      const content = bp.content?.brands ?? [];
      if (content.length) {
        await step("Marka açıklamaları + SEO", async () => {
          let n = 0;
          for (let i = 0; i < content.length; i += 5) {
            await Promise.all(content.slice(i, i + 5).map(async (tc) => {
              const id = st.brandId[tc.ref];
              if (!id) return;
              if (tc.description) await wooSetTermDescription(cred, "/products/brands", id, tc.description);
              await vst("/seo-meta", { type: "term", id, seo: { title: tc.seoTitle, description: tc.seoDesc, focus: tc.focus } }).catch(() => null);
              n++;
            }));
          }
          return `${n} marka`;
        });
      }
    }

    if (phase === "compat") {
      // Uyumlu ürünler (Pivomart "_pm_related"): PivoXML'de ONAYLI gruplar, ana ürünü bu mağazada olanlar, YALNIZ bu siteye.
      // Uyumlu ürün bu mağazada yayında değilse sitede görünmez → rapora yazılır (mağazaya eklenmesi önerilir).
      const ids = (bp.cardIds ?? []).slice(0, bp.selection.targetCount);
      const r = await compatAnchorsAmong(tid, ids);
      await step(`Uyumlu ürünler gönderildi (${r.anchors.length} ana ürün)`, async () => {
        if (!r.anchors.length) return "seçilen ürünlerde onaylı uyumlu ürün grubu yok (Ürünler > Uyumlu Ürünler)";
        const p = await pushCompatAnchors(tid, r.anchors, { channelId });
        if (p.failed && !p.written) throw new Error(p.errors[0] ?? "yazılamadı");
        return `${p.written} üründe güncellendi${p.unchanged ? `, ${p.unchanged} zaten güncel` : ""}${p.failed ? `, ${p.failed} hata: ${p.errors[0] ?? ""}` : ""}`;
      });
      if (r.missing.length) {
        steps.push({ step: "Bu mağazada olmayan uyumlu ürünler", ok: true, detail: `${r.missing.length} ürün sitede görünmez (mağazaya ekleyin): ${r.missing.slice(0, 6).map((m) => m.name).join("; ")}${r.missing.length > 6 ? "…" : ""}` });
      }
    }

    if (phase === "pages") {
      const lang = bp.rules.language ?? "tr_TR";
      const L = legacy(bp);
      const facts = storeFacts(L);
      const put = async (slug: string, title: string, content: string, legal = false, wcPage?: string, role?: "front" | "posts") => {
        const r = await vst("/page", { slug, title, content, status: "publish", ...(wcPage ? { wc_page: wcPage } : {}), ...(role === "front" ? { is_front: true } : role === "posts" ? { is_posts_page: true } : {}) }, "POST", 60_000);
        const id = Number(r.page_id ?? 0);
        if (id) st.pages = [...st.pages.filter((p) => p.slug !== slug), { slug: String(r.slug ?? slug), title, id, legal }];
      };
      await step("Mağaza (shop) sayfası", async () => { await put("magaza", "Mağaza", "", false, "shop"); });
      // Blog: WordPress "yazılar sayfası" (page_for_posts). SIRA ÖNEMLİ: eklenti is_posts_page'de show_on_front='page' yapar;
      // ana sayfa atanmamışsa kök adres blog listesine düşerdi → önce boş "Ana Sayfa" ön sayfa (front-page.php "home"
      // düzenini çizer, içerik kullanılmaz), sonra "Blog". Site > Yazılar'dan gönderilen yazılar /blog/ altında listelenir.
      await step("Ana sayfa + Blog sayfası", async () => {
        await put("anasayfa", "Ana Sayfa", "", false, undefined, "front");
        await put("blog", "Blog", "", false, undefined, "posts");
      });
      const aiLegal = await Promise.race([
        generateLegalPages(tid, { storeName: plan!.storeName, storeUrl: cred.storeUrl, niche: bp.niche, company: bp.company, facts }, lang).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 75_000)),
      ]);
      const docs = buildCorporatePages({ storeName: plan!.storeName, storeUrl: cred.storeUrl, company: bp.company, about: { heading: "Hakkımızda", body: plan!.about }, language: lang, aiContent: aiLegal ?? undefined, facts });
      const LEGAL = new Set(["mesafeli-satis-sozlesmesi", "on-bilgilendirme", "gizlilik-politikasi", "iade-ve-iptal-kosullari", "cerez-politikasi", "odeme-ve-teslimat"]);
      await step(`Kurumsal + yasal sayfalar (${docs.length})${aiLegal ? " · AI" : " · şablon"}`, async () => {
        await Promise.all(docs.map((d) => put(d.slug, d.title, d.slug === "hakkimizda" && plan!.about ? plan!.about : d.content, LEGAL.has(d.slug), d.wcPage)));
      });
      await step("Sipariş takip, banka hesapları, yardım sayfaları", async () => {
        await Promise.all([
          put("siparis-takip", "Sipariş Takibi", ""),
          ...(bp.bank?.some((b) => b.iban.trim()) ? [put("banka-hesap-bilgileri", "Banka Hesap Bilgileri", "")] : []),
          put("yardim", "Yardım", plan!.faq.length ? "" : "<p>Sorularınız için bizimle iletişime geçebilirsiniz.</p>"),
        ]);
      });
    }

    if (phase === "apply") {
      const { pkg, missing } = composePackage(plan!, {
        digest: bp.digest!, catalog: CATALOG, catSlug: st.catSlug, brandSlug: st.brandSlug, images: bp.images,
        facts: {
          hazirlikGunu: bp.rules.handlingDays, iadeSuresi: bp.rules.returnDays, iadeKargo: bp.rules.returnShippingPayer === "buyer" ? "Alıcı" : "Satıcı",
          kesimSaati: bp.rules.cutoff, whatsapp: bp.extra.whatsapp ?? bp.company.whatsapp, calismaSaatleri: bp.extra.hours, iadeFirmalari: bp.extra.returnCarriers,
        },
        social: bp.social, pages: st.pages, maintenance: true,
      });
      await step("Paket doğrulandı", async () => {
        const r = await vstRequest(cred, "/pivomart/apply", { method: "POST", body: JSON.stringify({ package: pkg, dry: true }), signal: AbortSignal.timeout(60_000) });
        const j = (await r.json().catch(() => ({}))) as { errors?: string[] };
        if (!r.ok) throw new Error((j.errors ?? []).join("; ") || `HTTP ${r.status}`);
      });
      if (steps.every((s) => s.ok)) {
        await step("Tasarım, ana sayfa, sayfa düzenleri ve menüler kuruldu", async () => {
          const j = await vst("/pivomart/apply", { package: pkg }, "POST", 280_000) as { warnings?: string[]; missing?: string[]; written?: { layouts?: string[]; menus?: string[]; images?: number } };
          st.report = { warnings: j.warnings ?? [], missing: [...missing, ...(j.missing ?? [])] };
          return `${j.written?.layouts?.length ?? 0} düzen, ${j.written?.menus?.length ?? 0} menü, ${j.written?.images ?? 0} görsel${st.report.missing.length ? ` · ${st.report.missing.length} başvuru bulunamadı` : ""}`;
        });
      }
    }

    if (phase === "seo") {
      const metas = bp.content?.pages ?? [];
      await step("Sayfa meta bilgileri", async () => {
        let n = 0;
        for (const m of metas) {
          const page = st.pages.find((p) => p.slug === m.slug);
          if (!page) continue;
          await vst("/seo-meta", { type: "post", id: page.id, seo: { title: m.seoTitle, description: m.seoDesc } }).catch(() => null);
          n++;
        }
        return `${n} sayfa (ana sayfa açıklaması slogandan, liste sayfaları kendi metninden)`;
      });
    }

    if (phase === "check") {
      await step("Ana sayfa açılıyor", async () => {
        const p = await vst("/pivomart/preview", { ttl: 3600 }) as { url?: string };
        if (!p.url) throw new Error("önizleme bağlantısı alınamadı");
        const r = await fetch(p.url, { signal: AbortSignal.timeout(60_000), redirect: "follow" });
        const html = await r.text();
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        if (!/pm-/.test(html)) throw new Error("sayfa Pivomart ile çizilmedi");
        return "200";
      });
      await step("Site kategorileri ve ürünler", async () => {
        const fixed = await fixStray();
        const cats = await siteCats();
        const flat = cats.filter((c) => c.name.includes(","));
        if (flat.length) {
          const n = flat.reduce((a, c) => a + c.count, 0);
          throw new Error(`${flat.length} kategori adı virgüllü yol ("A,B,C"), içinde ${n} ürün — bu ürünlerin kategorisi ağaçta yok; Site > Ürünler'den kategori seçin ya da ağaca ekleyin`);
        }
        const note = fixed === "yok" ? "" : ` · ${fixed}`;
        return `${cats.filter((c) => c.count > 0).length} dolu kategori · ${st.published ?? 0} ürün yayında${st.failed ? ` · ${st.failed} ürün yayınlanamadı` : ""}${note}`;
      });
      // Google Merchant ürün beslemesi (Araçlar > Platform Feedleri): yoksa açılır; Merchant Center'a bu adres eklenir.
      await step("Google Merchant beslemesi", async () => {
        const feeds = await listPlatformFeeds(tid, channelId);
        if (feeds.some((f) => f.platform === "google")) return "zaten var (Araçlar > Platform Feedleri)";
        const r = await createPlatformFeedAction({ channelId, name: `${plan!.storeName} — Google Merchant`, platform: "google" });
        if (!r.ok) throw new Error(r.error ?? "oluşturulamadı");
        return "oluşturuldu — Araçlar > Platform Feedleri'nden adresi Merchant Center'a ekleyin";
      });
      if (st.report?.missing.length) steps.push({ step: "Bulunamayan başvurular", ok: true, detail: st.report.missing.slice(0, 10).join(", ") });
    }
  } catch (e) {
    steps.push({ step: "Faz başlatılamadı", ok: false, detail: (e as Error).message });
  }
  const ok = steps.every((s) => s.ok);
  if (!more) st.done[phase] = { ok, at: new Date().toISOString(), detail: steps.filter((s) => !s.ok).map((s) => s.detail).join("; ").slice(0, 300) || undefined };
  await pmSaveBlueprint(channelId, bp).catch(() => {});
  return { ok, steps, bp, more };
}

/** Süreli önizleme bağlantısı (bakım modunu aşar). */
export async function pmPreview(channelId: string): Promise<{ ok: boolean; url?: string; error?: string }> {
  try {
    const { cred } = await ctx(channelId);
    const r = await vstRequest(cred, "/pivomart/preview", { method: "POST", body: JSON.stringify({ ttl: 3600 }) });
    const j = (await r.json().catch(() => ({}))) as { url?: string; message?: string };
    return r.ok && j.url ? { ok: true, url: j.url } : { ok: false, error: j.message ?? `HTTP ${r.status}` };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bölümü değiştirip yalnız ana sayfayı yeniden uygula ("Uygula" düğmesi). */
export async function pmApplyHome(channelId: string, bp: PmBlueprint): Promise<{ ok: boolean; error?: string }> {
  const r = await pmBuildPhase(channelId, bp, "apply");
  return r.ok ? { ok: true } : { ok: false, error: r.steps.filter((s) => !s.ok).map((s) => s.detail).join("; ") };
}

/** Mağazayı ziyaretçilere aç (bakım modu kapanır). */
export async function pmOpenStore(channelId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { tid, cred } = await ctx(channelId);
    const r = await vstRequest(cred, "/pivomart/settings", { method: "PUT", body: JSON.stringify({ values: { "maintenance.enabled": false } }) });
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const uid = await currentUserId().catch(() => null);
    await logAuditEvents(tid, [{ userId: uid, action: "store.open", entity: "channel", entityId: channelId, meta: { note: "Mağaza Kurucu: mağaza ziyaretçilere açıldı (bakım modu kapandı)" } }]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Seçilen kartların adları (sihirbaz özet listesi). */
export async function pmCardNames(ids: string[]): Promise<{ id: string; name: string; sku: string | null }[]> {
  const tid = await currentTenantId();
  if (!tid || !ids.length) return [];
  const rows = await listMscsByIdsOrSkus(tid, ids.slice(0, 200), []).catch(() => []);
  return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku ?? null }));
}

/** WooCommerce REST'in marka uç noktası var mı (WooCommerce ≥9.6). */
export async function pmBrandSupport(channelId: string): Promise<boolean> {
  try { const { cred } = await ctx(channelId); const r = await wooRequest(cred, "/products/brands?per_page=1"); return r.ok; } catch { return false; }
}
