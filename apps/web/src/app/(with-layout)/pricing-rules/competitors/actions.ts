"use server";
import * as cron from "cron-parser";
import {
  listScrapeTargets, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget,
  listRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, clearOrphanReprices, listScrapeEvents, deleteScrapeEvents, clearScrapeEvents, getBrandCategoryFacets,
  listCompetitorLinksForTenant, searchProducts as searchCatalog, type ProductSearchHit, addCompetitorLink, deleteCompetitorLink, updateCompetitorLink,
  listChannelsPage, getTenantLimit, countTrackedProducts, listActivePricingRules, listSitePublicationsForMscs, isMscTracked, listRecentObservations, listMscsByIdsOrSkus, getScrapeTarget,
  patchTargetDiscovery, listCompetitorSuggestions, suggestionCounts, getPendingSuggestionsByIds, setSuggestionsStatus,
  type SuggestionFilters, type CompetitorSuggestionRow, listRepricedOrders, type RepricedOrderRow,
  type ScrapeTargetRow, type ScrapeTargetInput, type RepricingRuleRow, type RepricingRuleInput, type ScrapeEventRow, type BrandCategoryFacets,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueScrape } from "@/lib/scraper/queue";
import { mscPricingOf, prCtx, syncManyPublished, toPrRules } from "@/lib/msc/publishCore";
import { ruleMatches } from "@/lib/msc/pricingRules";
import { recomputeReprices, repriceRuleMatches, sitePricesOf, type SitePrice } from "@/lib/scraper/repriceRun";
import { fetchHtml, userAgentFor } from "@/lib/scraper/fetchBasic";
import { extract, type Selectors } from "@/lib/scraper/extract";
import { compPackOf, namePack, scaleToOurPack } from "@/lib/scraper/pack";
import { parsePageProduct } from "@/lib/scraper/discoverParse";
import { akakcePosition, isAkakceProductUrl, ourSellerSet, parseAkakcePage } from "@/lib/scraper/akakce";
import { listOurStoreHints, listCompetitorPositions } from "@velocity/db";
import { linkAppliesToSite } from "@/lib/scraper/sites";
import { compareSites, siteSummary, type SiteComp } from "@/lib/scraper/siteCompare";
import { evaluatePositions } from "@/lib/scraper/positions";

export async function getTargets(): Promise<ScrapeTargetRow[]> { const t = await currentTenantId(); return t ? listScrapeTargets(t) : []; }
export async function saveTarget(id: string | null, input: ScrapeTargetInput & { name: string }): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  if (id) { await updateScrapeTarget(t, id, input); return { ok: true }; }
  // Yeni rakip site: adresi varsa ürün keşfi hemen başlar (sitemap/robots/llms → öneriler; sayfalar worker'da sırayla doğrulanır).
  const created = await createScrapeTarget(t, input);
  if (created.id && (input.baseUrl || input.sitemapUrl)) await startDiscovery(created.id).catch(() => {});
  return { ok: true };
}
export async function removeTarget(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteScrapeTarget(t, id); return { ok: true }; }
export async function runTargetNow(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await enqueueScrape({ tenantId: t, targetId: id, trigger: "manual" }); return { ok: true }; }
export async function getTargetEvents(targetId: string): Promise<ScrapeEventRow[]> { const t = await currentTenantId(); return t ? listScrapeEvents(t, { targetId, limit: 60 }) : []; }

// ————— Çalışma Takvimi & Loglar —————
function cronNext(expr: string, from: Date): Date | null {
  try {
    const anyCron = cron as unknown as { CronExpressionParser?: { parse: (e: string, o: object) => { next: () => { toDate: () => Date } } }; default?: { parseExpression: (e: string, o: object) => { next: () => { toDate: () => Date } } }; parseExpression?: (e: string, o: object) => { next: () => { toDate: () => Date } } };
    if (anyCron.CronExpressionParser) return anyCron.CronExpressionParser.parse(expr, { currentDate: from }).next().toDate();
    const p = anyCron.default ?? anyCron;
    return p.parseExpression!(expr, { currentDate: from }).next().toDate();
  } catch { return null; }
}
export interface ScheduleRow { id: string; name: string; cron: string; scheduleActive: boolean; lastRunAt: string | null; nextRunAt: string | null; health: string }
export async function getSchedule(): Promise<ScheduleRow[]> {
  const t = await currentTenantId(); if (!t) return [];
  const now = new Date();
  return (await listScrapeTargets(t))
    .filter((x) => x.active && x.cron && x.cron !== "manual")
    .map((x) => ({ id: x.id, name: x.name, cron: x.cron, scheduleActive: x.scheduleActive, lastRunAt: x.lastRunAt ? new Date(x.lastRunAt).toISOString() : null, nextRunAt: x.scheduleActive ? (cronNext(x.cron, now)?.toISOString() ?? null) : null, health: x.health }));
}

export interface LogRow { id: string; kind: string; message: string; oldValue: string | null; newValue: string | null; createdAt: string; targetName: string }
export async function getScrapeLogs(): Promise<LogRow[]> {
  const t = await currentTenantId(); if (!t) return [];
  const [events, targets] = await Promise.all([listScrapeEvents(t, { limit: 300 }), listScrapeTargets(t)]);
  const nameById = new Map(targets.map((x) => [x.id, x.name]));
  return events.map((e) => ({ id: e.id, kind: e.kind, message: e.message, oldValue: e.oldValue, newValue: e.newValue, createdAt: new Date(e.createdAt).toISOString(), targetName: nameById.get(e.targetId) ?? "—" }));
}
export async function deleteLogs(ids: string[]): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteScrapeEvents(t, ids); return { ok: true }; }
export async function clearAllLogs(): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await clearScrapeEvents(t); return { ok: true }; }

export async function getRules(): Promise<RepricingRuleRow[]> { const t = await currentTenantId(); return t ? listRepricingRules(t) : []; }
export async function saveRule(id: string | null, input: RepricingRuleInput & { name: string }): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  if (id) {
    const { affectedMscIds } = await updateRepricingRule(t, id, input);
    // Kural pasifleştiyse reprice override'ları temizlendi → ürünler baz fiyata döndü; güncel
    // fiyatı kanallara gönder (yoksa site eski repriced fiyatta kalır).
    if (affectedMscIds.length) { try { await syncManyPublished(t, affectedMscIds, "manual"); } catch { /* sonraki turda toparlar */ } }
  } else await createRepricingRule(t, input);
  // Kural değişti → takipteki kartların otomatik fiyatı rakiplerin SON okunan fiyatlarıyla hemen yeniden hesaplanır
  // (bir sonraki çekimi beklemeden; değişen fiyat sitelere gider).
  try { await recomputeReprices(t); } catch { /* sonraki çekimde toparlar */ }
  return { ok: true };
}
export async function removeRule(id: string): Promise<{ ok: boolean; reverted?: number }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  const { affectedMscIds } = await deleteRepricingRule(t, id); // kuralı sil + reprice override'larını temizle
  // Etkilenen ürünler baz fiyata döndü → güncel fiyatı kanallara gönder (aksi halde site eski repriced fiyatta kalır).
  if (affectedMscIds.length) { try { await syncManyPublished(t, affectedMscIds, "manual"); } catch { /* senkron sonraki turda toparlar */ } }
  // Silinen kuralın ürünlerine artık başka bir kural uyuyor olabilir → hemen yeniden hesapla.
  try { await recomputeReprices(t); } catch { /* sonraki çekimde toparlar */ }
  return { ok: true, reverted: affectedMscIds.length };
}

/** Eski silmelerden kalan "yetim" reprice override'larını temizler (kuralı silinmiş ürünler baz fiyata döner + kanallara gönderilir). */
export async function fixOrphanReprices(): Promise<{ ok: boolean; reverted?: number }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  const { affectedMscIds } = await clearOrphanReprices(t);
  if (affectedMscIds.length) { try { await syncManyPublished(t, affectedMscIds, "manual"); } catch { /* sonraki turda toparlar */ } }
  // Takılı fiyatlar temizlendi; geçerli kuralı olan kartlar güncel rakip fiyatıyla yeniden hesaplanır.
  let fixed = 0;
  try { fixed = (await recomputeReprices(t)).changed; } catch { /* sonraki çekimde toparlar */ }
  return { ok: true, reverted: affectedMscIds.length + fixed };
}
export async function getScopeFacets(): Promise<BrandCategoryFacets> { const t = await currentTenantId(); return t ? getBrandCategoryFacets(t) : { brands: [], categories: [] }; }

/** Rakip linki eklerken ürün arama: ad / SKU / barkod / model / marka — görsel, barkod, stok, satış fiyatıyla. */
export async function searchProducts(q: string): Promise<ProductSearchHit[]> {
  const t = await currentTenantId();
  return t && q.trim().length >= 2 ? (await searchCatalog(t, q.trim(), { limit: 12 })).rows : [];
}
/** Takip ekranından rakip link ekle. mscId null → bize ait olmayan ürün (title zorunlu, sadece takip). */
/** channelIds: bu rakibin kıyaslanacağı mağaza sitelerimiz (boş dizi = tüm siteler; kataloğdaki ürün için seçim ZORUNLU → undefined reddedilir). */
export async function addTrackingLink(mscId: string | null, title: string | null, targetId: string, url: string, channelIds?: string[]): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!targetId || !url.trim()) return { ok: false, error: "Rakip site ve URL gerekli." };
  if (mscId && !channelIds) return { ok: false, error: "Bu rakibin hangi sitenizle karşılaştırılacağını seçin." };
  const sites = mscId ? await cleanStoreIds(t, channelIds ?? []) : [];
  if (sites === null) return { ok: false, error: "Seçilen site bulunamadı." };
  if (!mscId && !(title ?? "").trim()) return { ok: false, error: "Bir ürün seçin ya da takip adı girin." };
  const target = await getScrapeTarget(t, targetId);
  if (target?.kind === "akakce" && !isAkakceProductUrl(url.trim())) return { ok: false, error: "Akakçe ürün sayfası adresi girin (ör. https://www.akakce.com/…-fiyati,123456.html)." };
  const limitErr = await checkTrackLimit(t, mscId);
  if (limitErr) return { ok: false, error: limitErr };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim(), title: mscId ? null : (title ?? "").trim(), channelIds: sites });
  if (mscId) { try { await recomputeReprices(t, [mscId], { log: false }); } catch { /* sonraki çekimde toparlar */ } }
  return { ok: true };
}

/** Mağaza sitelerimiz (purpose=store) — rakip linki site seçimi için. */
export async function getStoreSites(): Promise<{ id: string; name: string }[]> {
  const t = await currentTenantId(); if (!t) return [];
  return storeSitesOf(t);
}
async function storeSitesOf(t: string): Promise<{ id: string; name: string }[]> {
  const page = await listChannelsPage(t, { pageIndex: 0, pageSize: 500 });
  return page.rows.filter((c) => c.status && (c.type === "woocommerce" || c.type === "smartstore"))
    .map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, "tr"));
}
/** Yalnız bu hesabın mağaza sitelerini bırakır; tümü seçiliyse boş dizi (= tüm siteler, sonradan eklenen site de dahil). Geçersiz id → null. */
async function cleanStoreIds(t: string, ids: string[]): Promise<string[] | null> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return [];
  const stores = await storeSitesOf(t);
  const ok = uniq.filter((id) => stores.some((x) => x.id === id));
  if (ok.length !== uniq.length) return null;
  return ok.length === stores.length ? [] : ok;
}
/** Rakip takip kullanımı: kaç ürün takipte + paket limiti (null = sınırsız). */
export async function getTrackingUsage(): Promise<{ count: number; limit: number | null }> {
  const t = await currentTenantId();
  if (!t) return { count: 0, limit: null };
  const [count, limit] = await Promise.all([countTrackedProducts(t), getTenantLimit(t, "maxCompetitorProducts")]);
  return { count, limit };
}

/** Paket limiti: yeni bir ürün (henüz takipte değil) eklerken maxCompetitorProducts aşılırsa hata metni döner. */
async function checkTrackLimit(tenantId: string, mscId: string | null): Promise<string | null> {
  const limit = await getTenantLimit(tenantId, "maxCompetitorProducts");
  if (limit == null) return null; // sınırsız
  if (mscId && await isMscTracked(tenantId, mscId)) return null; // zaten takipte → yeni ürün sayılmaz
  if ((await countTrackedProducts(tenantId)) >= limit) {
    return `Paket limitiniz doldu: en fazla ${limit} ürün rakip takibine alınabilir. Yeni ürün eklemek için paketinizi yükseltin.`;
  }
  return null;
}
/** Takip kaydını düzenle (URL; MSC'siz kayıtta takip adı). title undefined → dokunma. */
export async function editTrackingLink(linkId: string, url: string, title: string | null | undefined, channelIds?: string[], mscId?: string | null): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!url.trim()) return { ok: false, error: "URL gerekli." };
  const sites = channelIds === undefined ? undefined : await cleanStoreIds(t, channelIds);
  if (sites === null) return { ok: false, error: "Seçilen site bulunamadı." };
  await updateCompetitorLink(t, linkId, { url: url.trim(), title: title === undefined ? undefined : (title?.trim() || null), channelIds: sites });
  // Site kapsamı değişince otomatik fiyat o sitelerde hemen yeniden hesaplanır.
  if (sites !== undefined && mscId) { try { await recomputeReprices(t, [mscId], { log: false }); } catch { /* sonraki çekimde toparlar */ } }
  return { ok: true };
}
/** Takip ekranından rakip link sil. */
export async function removeTrackingLink(linkId: string): Promise<{ ok: boolean }> {
  const t = await currentTenantId();
  if (!t) return { ok: false };
  await deleteCompetitorLink(t, linkId);
  return { ok: true };
}

/** Takip grid'inden ürün bazlı basit kural: rakibin altına/üstüne veya kaldırılırsa kapat. */
export async function createProductRule(mscId: string, productName: string, kind: "below" | "above" | "close", percent: number, minMarginPct = 10): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!Number.isFinite(minMarginPct) || minMarginPct < 0 || minMarginPct > 1000) return { ok: false, error: "En düşük kâr marjı 0–1000 arası olmalı." };
  const effectType = kind === "below" ? "percent_below" : kind === "above" ? "percent_above" : "close_on_removal";
  const name = kind === "below" ? `${productName} — rakip %${percent} altı` : kind === "above" ? `${productName} — rakip %${percent} üstü` : `${productName} — kaldırılırsa kapat`;
  await createRepricingRule(t, { name, scope: "product", scopeValue: mscId, effectType, effectValue: String(kind === "close" ? 0 : percent || 0), minMarginPct: String(minMarginPct), isActive: true });
  try { await recomputeReprices(t, [mscId]); } catch { /* sonraki çekimde toparlar */ }
  return { ok: true };
}

/** Otomatik fiyat kuralı penceresinin sağ paneli: ürünün maliyeti, Ekstra Kârı, ona uyan fiyat kuralları (site fark etmez),
 *  site site fiyatı (KDV hariç, kurallar dahil, otomatik fiyat HARİÇ) ve ona zaten uyan otomatik fiyat kuralları. */
export interface QuickRuleInfo {
  ok: boolean; error?: string;
  netCost: number; vatRate: number; extraShipping: number; baseExVat: number;
  supplierMargin: number; marginValue: number; marginType: string;
  rules: { id: string; name: string; effectType: string; effectValue: number; sites: string }[];
  sites: { channelId: string; name: string; exVat: number }[];
  repriceRules: { name: string; effectType: string; effectValue: string; minMarginPct: string; scope: string }[];
}
export async function getQuickRuleInfo(mscId: string): Promise<QuickRuleInfo> {
  const empty: QuickRuleInfo = { ok: false, netCost: 0, vatRate: 0, extraShipping: 0, baseExVat: 0, supplierMargin: 0, marginValue: 0, marginType: "percent", rules: [], sites: [], repriceRules: [] };
  const t = await currentTenantId();
  if (!t) return { ...empty, error: "Oturum yok." };
  try {
    const [[m], pubs, prRows, rp, chans] = await Promise.all([
      listMscsByIdsOrSkus(t, [mscId], []), listSitePublicationsForMscs(t, [mscId]), listActivePricingRules(t), listRepricingRules(t),
      listChannelsPage(t, { pageIndex: 0, pageSize: 500 }),
    ]);
    if (!m) return { ...empty, error: "Ürün bulunamadı." };
    const pricing = mscPricingOf(m);
    const chName = new Map(chans.rows.map((c) => [c.id, c.name]));
    const ctx = prCtx(m);
    const prRules = toPrRules(prRows);
    const rules = prRules.filter((r) => r.isActive && ruleMatches(r, ctx)).sort((a, b) => a.priority - b.priority).map((r) => ({
      id: r.id, name: r.name, effectType: r.effectType, effectValue: typeof r.effectValue === "number" ? r.effectValue : parseFloat(r.effectValue) || 0,
      sites: r.channelIds.length ? r.channelIds.map((id) => chName.get(id) ?? "Silinmiş site").join(", ") : "Tüm siteler",
    }));
    // Otomatik fiyat hariç site fiyatı: sitePricesOf'un baseExVat'ı (kurallar dahil, ek kargo dahil) − ek kargo.
    const ship = parseFloat(m.extraShipping ?? "") || 0;
    const sites = sitePricesOf(m, prRules, pubs).map((x) => ({ channelId: x.channelId, name: x.name, exVat: x.baseExVat - ship }));
    const repriceRules = rp.filter((r) => r.isActive && repriceRuleMatches(r, m)).map((r) => ({
      name: r.name, effectType: r.effectType, effectValue: String(r.effectValue), minMarginPct: String(r.minMarginPct), scope: r.scope,
    }));
    return {
      ok: true, netCost: pricing.netCostTRY, vatRate: parseFloat(m.vatRate ?? "") || 0, extraShipping: ship, baseExVat: pricing.saleExVatTRY,
      supplierMargin: parseFloat(m.supplierMargin ?? "") || 0, marginValue: parseFloat(m.marginValue ?? "") || 0, marginType: m.marginType ?? "percent",
      rules, sites, repriceRules,
    };
  } catch (e) {
    return { ...empty, error: (e as Error).message || "Okunamadı." };
  }
}

// ————— Çalışma alanı (yeniden tasarım): ürün bazlı karşılaştırma + özet —————
export interface CompOffer {
  linkId: string; targetId: string; targetName: string; url: string; price: number | null; stock: string | null;
  lastScrapedAt: string | null; lastError: string | null; history: number[];
  /** Birim fiyat kıyası: rakibin paket adedi, adet fiyatı ve BİZİM paket ölçeğine çevrilmiş fiyatı (kıyas/sıralama bununla). */
  pack: number; unitPrice: number | null; scaledPrice: number | null; normalized: boolean;
  /** 0203: kıyaslandığı mağaza siteleri (boş = tüm siteler) ve okunur adları. */
  channelIds: string[]; siteLabel: string;
}
/** Fiyat Karşılaştırma satırı = ürün (katalog dışı link = tek satır). 0203: her site o siteye bağlı rakiplerle ayrı kıyaslanır (`sites`);
 *  satırın fiyat/fark/durumu EN AVANTAJLI siteden (en az bir sitede ucuzsak "ucuz") — channelId/siteName o site. */
export interface CompProduct {
  key: string; mscId: string | null; channelId: string | null; siteName: string | null; name: string; sku: string | null; image: string | null; brand: string | null; category: string | null;
  /** KDV dahil: gösterilen sitede geçen fiyat (otomatik fiyat varsa o), otomatik fiyat olmasaydı fiyat. repriced = en az bir sitede otomatik fiyat etkin. */
  ourPrice: number | null; basePrice: number | null; repriced: boolean;
  /** Site site döküm (KDV dahil; published=false → yayında değil, tahmini). */
  sites: SiteComp[]; siteSummary: string | null; repriceRuleId: string | null; repriceUpdatedAt: string | null;
  offers: CompOffer[]; best: CompOffer | null; diff: number | null; diffPct: number | null;
  status: "expensive" | "cheaper" | "equal" | "nodata" | "external" | "error"; rank: number | null; competitors: number;
  /** Bizim paket adedi (kart adından) ve adet fiyatımız; kartın adet artış miktarı (min. satış). */
  ourPack: number; ourUnitPrice: number | null; minQty: number;
}
export interface CompetitorDashboard {
  products: CompProduct[];
  usage: { count: number; limit: number | null };
  targets: { id: string; name: string; health: string; cron: string; scheduleActive: boolean; lastRunAt: string | null; nextRunAt: string | null; links: number }[];
  rules: RepricingRuleRow[];
  /** Mağaza sitelerimiz (süzgeç + link site seçimi). */
  stores: { id: string; name: string }[];
}

/** Tek çağrıda ekranın tüm verisi. Fiyatlar KDV dahil (rakip KDV hariç yayınlıyorsa KDV eklenir). */
export async function getCompetitorDashboard(): Promise<CompetitorDashboard> {
  const t = await currentTenantId();
  if (!t) return { products: [], usage: { count: 0, limit: null }, targets: [], rules: [], stores: [] };
  const [links, usage, targets, rules, obs, stores] = await Promise.all([
    listCompetitorLinksForTenant(t), getTrackingUsage(), listScrapeTargets(t), listRepricingRules(t), listRecentObservations(t, { perLink: 14 }), storeSitesOf(t),
  ]);
  const storeName = new Map(stores.map((x) => [x.id, x.name]));
  const siteLabel = (ids: string[]) => (ids.length ? ids.map((id) => storeName.get(id) ?? "Pasif/silinmiş site").join(", ") : "Tüm siteler");
  const hist = new Map<string, number[]>();
  for (const o of obs) { const a = hist.get(o.linkId) ?? []; a.push(o.price); hist.set(o.linkId, a); }
  const mscIds = [...new Set(links.map((l) => l.mscId).filter((x): x is string => !!x))];
  const [cards, pubs, prRows] = mscIds.length
    ? await Promise.all([listMscsByIdsOrSkus(t, mscIds, []), listSitePublicationsForMscs(t, mscIds), listActivePricingRules(t)])
    : [[], [], []] as const;
  // "Bizim fiyat" = sitede GERÇEKTE geçen fiyat (baz + o sitenin fiyat kuralları + otomatik fiyat + ek kargo) — sitenin
  // kendisiyle birebir (publishCore.channelExVatPrice). 0203: her site ayrı satırda kendi fiyatıyla kıyaslanır.
  const prRules = toPrRules([...prRows]);
  const sitesBy = new Map<string, SitePrice[]>();
  const pubsBy = groupPubs(pubs);
  for (const c of cards) sitesBy.set(c.id, sitePricesOf(c, prRules, pubsBy.get(c.id) ?? []));

  // Ürün başına tek satır; her site o siteye bağlı rakiplerle (channel_ids boş = tüm siteler) ayrı kıyaslanır (lib/scraper/siteCompare).
  const groups = new Map<string, CompProduct>();
  const vatOf = new Map<string, number>();
  for (const l of links) {
    const vat = parseFloat(l.vatRate ?? "") || 0;
    const raw = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
    const toInc = (v: number) => (l.mscId && !l.pricesVatIncluded ? v * (1 + vat / 100) : v);
    const key = l.mscId ?? `ext:${l.linkId}`;
    let g = groups.get(key);
    if (!g) {
      vatOf.set(key, vat);
      g = {
        key, mscId: l.mscId, channelId: null, siteName: null, name: l.productName, sku: l.sku, image: l.image, brand: l.brand, category: l.category,
        ourPrice: null, basePrice: null, sites: [], siteSummary: null, repriced: false, repriceRuleId: l.repriceRuleId, repriceUpdatedAt: l.repriceUpdatedAt?.toISOString() ?? null,
        offers: [], best: null, diff: null, diffPct: null, status: "nodata", rank: null, competitors: 0,
        ourPack: l.mscId ? namePack(l.productName) : 1, ourUnitPrice: null, minQty: Math.max(1, l.orderIncrement ?? 1),
      };
      groups.set(key, g);
    }
    g.offers.push({
      linkId: l.linkId, targetId: l.targetId, targetName: l.targetKind === "akakce" && l.leaderName ? `${l.targetName} · ${l.leaderName}` : l.targetName, url: l.url, price: raw > 0 ? toInc(raw) : null, stock: l.lastStock,
      lastScrapedAt: l.lastScrapedAt?.toISOString() ?? null, lastError: l.lastError, history: (hist.get(l.linkId) ?? []).map(toInc),
      pack: compPackOf(l), unitPrice: null, scaledPrice: null, normalized: false, channelIds: l.channelIds ?? [], siteLabel: siteLabel(l.channelIds ?? []),
    });
  }
  for (const g of groups.values()) {
    g.competitors = g.offers.length;
    if (!g.mscId) {
      g.status = "external";
      for (const o of g.offers) o.scaledPrice = o.price;
      g.best = g.offers.find((o) => o.price != null) ?? null;
      continue;
    }
    const inc = (v: number) => v * (1 + (vatOf.get(g.key) ?? 0) / 100);
    const siteIn = (sitesBy.get(g.mscId) ?? []).map((x) => ({ channelId: x.channelId, name: x.name, price: inc(x.exVat), base: inc(x.baseExVat) }));
    const cmp = compareSites(siteIn, g.offers.map((o) => ({ linkId: o.linkId, channelIds: o.channelIds, price: o.price, pack: o.pack })), g.ourPack);
    g.sites = cmp.perSite;
    g.siteSummary = siteSummary(cmp.perSite);
    g.repriced = cmp.perSite.some((x) => x.repriced);
    const pick = cmp.pick;
    g.channelId = pick?.channelId || null; g.siteName = pick?.published ? pick.name : null;
    g.ourPrice = pick?.price ?? null; g.basePrice = pick?.base ?? null;
    g.ourUnitPrice = g.ourPrice != null ? g.ourPrice / Math.max(1, g.ourPack) : null;
    // Teklifler gösterilen sitenin fiyat ölçeğinde bizim pakete çevrilir (paket şüphesi kontrolü bu fiyata göre).
    for (const o of g.offers) {
      if (o.price == null) continue;
      const sc = scaleToOurPack(o.price, o.pack, g.ourPack, g.ourPrice);
      o.scaledPrice = sc.price; o.unitPrice = sc.unit; o.normalized = sc.normalized;
    }
    g.best = pick?.bestLinkId ? g.offers.find((o) => o.linkId === pick.bestLinkId) ?? null : null;
    if (!pick || pick.status === "nodata") { g.status = g.offers.some((o) => o.lastError) ? "error" : "nodata"; g.competitors = pick?.competitors ?? 0; continue; }
    g.diff = pick.diff; g.diffPct = pick.diffPct; g.status = pick.status; g.rank = pick.rank; g.competitors = pick.competitors;
  }
  const now = new Date();
  const linkCount = new Map<string, number>();
  for (const l of links) linkCount.set(l.targetId, (linkCount.get(l.targetId) ?? 0) + 1);
  return {
    products: [...groups.values()],
    usage,
    targets: targets.map((x) => ({
      id: x.id, name: x.name, health: x.health, cron: x.cron, scheduleActive: x.scheduleActive,
      lastRunAt: x.lastRunAt ? new Date(x.lastRunAt).toISOString() : null,
      nextRunAt: x.active && x.scheduleActive && x.cron && x.cron !== "manual" ? (cronNext(x.cron, now)?.toISOString() ?? null) : null,
      links: linkCount.get(x.id) ?? 0,
    })),
    rules,
    stores,
  };
}

/** Bir ürünün tüm rakip linklerinin fiyat geçmişi (son 90 gözlem) — ürün paneli grafiği. KDV dahil normalize. */
export async function getProductPriceHistory(linkIds: string[], vatRate: number, vatIncluded: Record<string, boolean>): Promise<{ linkId: string; points: { t: string; p: number }[] }[]> {
  const t = await currentTenantId(); if (!t || !linkIds.length) return [];
  const obs = await listRecentObservations(t, { perLink: 90, linkIds: linkIds.slice(0, 20) });
  const by = new Map<string, { t: string; p: number }[]>();
  for (const o of obs) {
    const p = vatIncluded[o.linkId] === false ? o.price * (1 + vatRate / 100) : o.price;
    const a = by.get(o.linkId) ?? []; a.push({ t: o.at.toISOString(), p }); by.set(o.linkId, a);
  }
  return [...by.entries()].map(([linkId, points]) => ({ linkId, points }));
}

/** Tüm aktif rakip siteleri şimdi çek (kuyruğa al). */
export async function runAllTargetsNow(): Promise<{ ok: boolean; queued: number }> {
  const t = await currentTenantId(); if (!t) return { ok: false, queued: 0 };
  const targets = (await listScrapeTargets(t)).filter((x) => x.active);
  for (const x of targets) await enqueueScrape({ tenantId: t, targetId: x.id, trigger: "manual" });
  return { ok: true, queued: targets.length };
}

/** Kuralı aç/kapa (kapatınca ürünler baz fiyata döner ve sitelere gönderilir — saveRule ile aynı yol). */
export async function setRuleActive(id: string, isActive: boolean): Promise<{ ok: boolean }> {
  return saveRule(id, { isActive } as RepricingRuleInput & { name: string });
}

export interface SelectorTestResult { ok: boolean; error?: string; ms?: number; values?: Record<string, string | number | null>; effectivePrice?: number | null; imageAuto?: boolean }
/** Rakip site formunda "Seçicileri test et": örnek ürün sayfasını çekip her alanın ne okunduğunu gösterir (kaydetmez). */
export async function testTargetSelectors(input: { url: string; uaPreset: string; uaCustom?: string | null; selectors: Selectors }): Promise<SelectorTestResult> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  const url = (input.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: "Geçerli bir ürün sayfası adresi girin (https://…)." };
  const t0 = Date.now();
  const res = await fetchHtml(url, userAgentFor(input.uaPreset, input.uaCustom));
  if (!res.ok || !res.html) return { ok: false, error: `Sayfa açılamadı: ${res.error ?? "bilinmeyen hata"}`, ms: Date.now() - t0 };
  try {
    const d = extract(res.html, input.selectors);
    // Görsel seçicisi boşsa otomatik okunan görsel (JSON-LD / microdata / og:image) gösterilir — seçiciye gerek var mı anlaşılsın.
    const auto = d.image ? null : parsePageProduct(res.html)?.image ?? null;
    const img = d.image ?? auto;
    let image: string | null = null;
    try { image = img ? new URL(img, url).href : null; } catch { image = null; }
    return {
      ok: true, ms: Date.now() - t0,
      values: { name: d.name, brand: d.brand, breadcrumb: d.category, price: d.price, salePrice: d.salePrice, sku: d.sku, stock: d.stock, image },
      imageAuto: !!image && !d.image,
      effectivePrice: d.salePrice != null && d.salePrice > 0 ? d.salePrice : d.price,
    };
  } catch (e) { return { ok: false, error: (e as Error).message, ms: Date.now() - t0 }; }
}

/** Kayıtlı bir rakip sitenin seçicilerini, o siteye bağlı ilk linkle (ya da verilen URL ile) test eder. */
export async function testSavedTarget(targetId: string, url?: string): Promise<SelectorTestResult> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  const x = await getScrapeTarget(t, targetId);
  if (!x) return { ok: false, error: "Rakip site bulunamadı." };
  const sample = url || (await listCompetitorLinksForTenant(t)).find((l) => l.targetId === targetId)?.url;
  if (!sample) return { ok: false, error: "Bu siteye bağlı ürün linki yok — test için bir ürün sayfası adresi girin." };
  return testTargetSelectors({ url: sample, uaPreset: x.uaPreset, uaCustom: x.uaCustom, selectors: {
    nameSel: x.nameSel, nameType: x.nameType, brandSel: x.brandSel, brandType: x.brandType, breadcrumbSel: x.breadcrumbSel, breadcrumbType: x.breadcrumbType,
    priceSel: x.priceSel, priceType: x.priceType, salePriceSel: x.salePriceSel, salePriceType: x.salePriceType, skuSel: x.skuSel, skuType: x.skuType, stockSel: x.stockSel, stockType: x.stockType,
    imageSel: x.imageSel, imageType: x.imageType,
  } });
}

// ——— Ürün keşfi (sitemap + robots.txt + llms.txt → eşleştirme önerileri) ———

/** Rakip sitede ürünleri bul: sitemap/robots/llms okunur, yayındaki kartlarınla eşleştirilip öneri listesi üretilir. */
export async function startDiscovery(targetId: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  const target = await getScrapeTarget(t, targetId);
  if (!target) return { ok: false, error: "Rakip site bulunamadı." };
  if (target.kind !== "site") return { ok: false, error: "Platformlarda ürün keşfi yok — ürün sayfası adresini elle bağlayın." };
  if (!target.baseUrl && !target.sitemapUrl) return { ok: false, error: "Önce sitenin adresini (Base URL) girin." };
  await patchTargetDiscovery(t, targetId, { state: "queued", phase: "Sırada", queuedAt: new Date().toISOString() });
  await enqueueScrape({ tenantId: t, targetId, trigger: "manual", kind: "discover" });
  return { ok: true };
}

/** Yayınları karta göre grupla (kart başına tüm listeyi taramak binlerce kartta yavaş). */
function groupPubs<T extends { mscId: string }>(pubs: readonly T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const p of pubs) { const l = m.get(p.mscId); if (l) l.push(p); else m.set(p.mscId, [p]); }
  return m;
}

/** Öneri satırı + fiyat kıyası (Fiyat Karşılaştırma ile aynı hesap): ikisi de KDV dahil; rakip fiyatı BİZİM paket ölçeğine çevrilir
 *  (birim fiyat kıyası). diffPct + = biz pahalıyız. */
export type SuggestionView = CompetitorSuggestionRow & { ourPrice: number | null; ourStock: number | null; compPrice: number | null; diffPct: number | null; ourPack: number; compPack: number; packNormalized: boolean };
/** Ürün Önerileri filtreleri (offcanvas): SQL tarafı (rakip/güven/AI/arama) + fiyat/tedarikçi/yöntem/stok (hesaplanan alanlar). */
export interface SuggestionViewFilters extends SuggestionFilters {
  method?: "gtin" | "model" | "name"; verified?: boolean; priceStatus?: "expensive" | "cheaper" | "equal" | "nodata";
  minDiff?: number; maxDiff?: number; supplier?: string; stock?: "in" | "out"; hasImage?: boolean; ourStock?: "in" | "out";
}
export interface SuggestionFacets { suppliers: string[] }

async function suggestionViewAll(t: string, f: SuggestionViewFilters, search: string): Promise<{ rows: SuggestionView[]; facets: SuggestionFacets }> {
  const [page, targets] = await Promise.all([
    listCompetitorSuggestions(t, { pageIndex: 0, pageSize: 20000 }, { targetId: f.targetId, confidence: f.confidence, onlyAi: f.onlyAi, search: search || f.search }),
    listScrapeTargets(t),
  ]);
  const vatIncl = new Map(targets.map((x) => [x.id, x.pricesVatIncluded]));
  const sIds = [...new Set(page.rows.map((r) => r.mscId))];
  const [mscRows, sPubs, sRules] = await Promise.all([listMscsByIdsOrSkus(t, sIds, []), listSitePublicationsForMscs(t, sIds), listActivePricingRules(t)]);
  const mscs = new Map(mscRows.map((m) => [m.id, m]));
  const sPr = toPrRules(sRules);
  const sPubsBy = groupPubs(sPubs);
  const all = page.rows.map((r): SuggestionView => {
    const m = mscs.get(r.mscId);
    const vat = parseFloat(m?.vatRate ?? "") || 0;
    // Sitede geçen en yüksek fiyat (fiyat kuralları + otomatik fiyat dahil) — Fiyat Karşılaştırma ile aynı.
    const ourPrice = m ? Math.max(...sitePricesOf(m, sPr, sPubsBy.get(m.id) ?? []).map((x) => x.exVat)) * (1 + vat / 100) : null;
    const ourPack = namePack(r.mscName);
    const compPack = namePack(r.pageName || r.urlTitle || "");
    const rawComp = r.pagePrice != null && r.pagePrice > 0 ? (vatIncl.get(r.targetId) === false ? r.pagePrice * (1 + vat / 100) : r.pagePrice) : null;
    const sc = rawComp != null ? scaleToOurPack(rawComp, compPack, ourPack, ourPrice) : null;
    const compPrice = sc?.price ?? null;
    const diffPct = ourPrice != null && compPrice ? ((ourPrice - compPrice) / compPrice) * 100 : null;
    return { ...r, ourPrice, ourStock: m ? m.stock ?? 0 : null, compPrice, diffPct, ourPack, compPack, packNormalized: !!sc?.normalized };
  });
  const suppliers = [...new Set(all.map((r) => r.mscSupplier ?? "Manuel"))].sort((a, b) => a.localeCompare(b, "tr"));
  const status = (r: SuggestionView) => (r.diffPct == null ? "nodata" : Math.abs(r.diffPct) <= 1 ? "equal" : r.diffPct > 0 ? "expensive" : "cheaper");
  const rows = all.filter((r) =>
    (!f.method || r.method === f.method) && (!f.verified || r.verified) && (!f.priceStatus || status(r) === f.priceStatus)
    && (f.minDiff == null || (r.diffPct != null && r.diffPct >= f.minDiff)) && (f.maxDiff == null || (r.diffPct != null && r.diffPct <= f.maxDiff))
    && (!f.supplier || (r.mscSupplier ?? "Manuel") === f.supplier)
    && (!f.stock || (f.stock === "in" ? r.pageInStock === true : r.pageInStock === false))
    && (!f.hasImage || !!r.pageImage)
    && (!f.ourStock || (f.ourStock === "in" ? (r.ourStock ?? 0) > 0 : (r.ourStock ?? 0) <= 0)));
  return { rows, facets: { suppliers } };
}

const SUG_SORT: Record<string, (r: SuggestionView) => number | string | null> = {
  name: (r) => r.mscName, supplier: (r) => r.mscSupplier ?? "", score: (r) => (r.verdict === "accept" ? 10 : 0) + r.score + (r.verified ? 1 : 0),
  target: (r) => r.targetName, our: (r) => r.ourPrice, comp: (r) => r.compPrice, diff: (r) => r.diffPct,
};
export async function getSuggestions(q: { pageIndex: number; pageSize: number; sorting?: { id: string; desc: boolean }[]; globalFilter?: string }, f: SuggestionViewFilters):
  Promise<{ rows: SuggestionView[]; total: number; counts: Awaited<ReturnType<typeof suggestionCounts>>; facets: SuggestionFacets }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0, counts: [], facets: { suppliers: [] } };
  const [{ rows, facets }, counts] = await Promise.all([suggestionViewAll(t, f, q.globalFilter ?? ""), suggestionCounts(t)]);
  const s = q.sorting?.[0];
  const key = s ? SUG_SORT[s.id] : null;
  if (key) {
    const dir = s!.desc ? -1 : 1;
    // Boş değerler (fiyat yok) yönden bağımsız en sonda.
    rows.sort((a, b) => {
      const x = key(a), y = key(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y as string, "tr") : x - (y as number)) * dir;
    });
  }
  return { rows: rows.slice(q.pageIndex * q.pageSize, (q.pageIndex + 1) * q.pageSize), total: rows.length, counts, facets };
}
/** Filtreye uyan TÜM önerilerin id'leri (grid "eşleşen tümünü seç" ve toplu takibe al). */
export async function getSuggestionIds(f: SuggestionViewFilters, search: string): Promise<string[]> {
  const t = await currentTenantId();
  return t ? (await suggestionViewAll(t, f, search)).rows.map((r) => r.id) : [];
}
export async function getSuggestionCounts(): Promise<Awaited<ReturnType<typeof suggestionCounts>>> {
  const t = await currentTenantId();
  return t ? suggestionCounts(t) : [];
}

/** Önerileri takibe al (ids ya da filtreye uyanların hepsi). Paket limiti aşılırsa kalanlar öneri olarak bekler.
 *  Takibe alınan sitelerin fiyatı hemen çekilir. */
/** channelIds: takibe alınan rakiplerin kıyaslanacağı sitelerimiz (boş/yok = tüm siteler). */
export async function acceptSuggestions(input: { ids?: string[]; filter?: SuggestionViewFilters; search?: string; channelIds?: string[] }): Promise<{ ok: boolean; accepted: number; skipped: number; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, accepted: 0, skipped: 0, error: "Oturum yok." };
  const sites = await cleanStoreIds(t, input.channelIds ?? []);
  if (sites === null) return { ok: false, accepted: 0, skipped: 0, error: "Seçilen site bulunamadı." };
  const ids = input.ids ?? (input.filter ? (await suggestionViewAll(t, input.filter, input.search ?? "")).rows.map((r) => r.id) : []);
  const rows = await getPendingSuggestionsByIds(t, ids);
  const ok: string[] = [], targets = new Set<string>();
  let skipped = 0;
  for (const r of rows) {
    if (await checkTrackLimit(t, r.mscId)) { skipped++; continue; }
    await addCompetitorLink(t, { mscId: r.mscId, targetId: r.targetId, url: r.url, compName: r.compName, compPack: r.compName ? namePack(r.compName) : null, channelIds: sites });
    ok.push(r.id); targets.add(r.targetId);
  }
  await setSuggestionsStatus(t, ok, "accepted");
  for (const targetId of targets) await enqueueScrape({ tenantId: t, targetId, trigger: "manual" });
  return { ok: true, accepted: ok.length, skipped, error: skipped ? `Paket limiti doldu: ${skipped} öneri takibe alınamadı.` : undefined };
}
export async function rejectSuggestions(ids: string[]): Promise<{ ok: boolean; count: number }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, count: 0 };
  return { ok: true, count: (await setSuggestionsStatus(t, ids, "rejected")).length };
}

/** Siparişler sekmesi: otomatik fiyat etkinken gelen sipariş kalemleri (son 90 gün). */
export async function getRepricedOrders(): Promise<RepricedOrderRow[]> {
  const t = await currentTenantId(); if (!t) return [];
  return listRepricedOrders(t, 90);
}

// ————— Platformlar (Akakçe) —————
/** Akakçe platformunu ekle/güncelle: seçici yok; mağaza adlarımız + sıklık. Fiyatlar KDV dahil yayınlanır. */
export async function saveAkakceTarget(id: string | null, input: { ourSellers: string; cron: string }): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  const cronExpr = input.cron || "0 */6 * * *";
  const patch = { ourSellers: input.ourSellers.trim() || null, cron: cronExpr, scheduleActive: cronExpr !== "manual" };
  if (id) { await updateScrapeTarget(t, id, patch); return { ok: true }; }
  if ((await listScrapeTargets(t)).some((x) => x.kind === "akakce")) return { ok: false, error: "Akakçe zaten ekli." };
  await createScrapeTarget(t, { name: "Akakçe", kind: "akakce", baseUrl: "https://www.akakce.com", pricesVatIncluded: true, ...patch });
  return { ok: true };
}
/** Panelde dene: bir Akakçe ürün sayfasındaki satıcılar + bizim tanınıp tanınmadığımız. */
export async function testAkakce(url: string, ourSellers: string): Promise<{ ok: boolean; error?: string; name?: string | null; ourRank?: number | null; sellers?: { seller: string; price: number; ship: number | null; us: boolean }[] }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  if (!isAkakceProductUrl(url.trim())) return { ok: false, error: "Akakçe ürün sayfası adresi girin (…-fiyati,123456.html)." };
  const res = await fetchHtml(url.trim(), userAgentFor("chrome", null));
  if (!res.ok || !res.html) return { ok: false, error: `Sayfa açılamadı (${res.error ?? "erişim hatası"}).` };
  const p = parseAkakcePage(res.html, ourSellerSet([ourSellers, ...(await listOurStoreHints(t))]));
  if (!p) return { ok: false, error: "Sayfada satıcı listesi bulunamadı (sayfa yapısı değişmiş olabilir)." };
  return { ok: true, name: p.name, ourRank: akakcePosition(p).ourRank, sellers: p.offers.map((o) => ({ seller: o.seller, price: o.price, ship: o.ship, us: o.us })) };
}

export interface PositionRowView {
  mscId: string; name: string; sku: string | null; image: string | null;
  /** Konum kapsamı: 'site:<channel id>' (o sitemiz ↔ ona bağlı rakip siteler) ya da platform link id'si. */
  scope: string; siteName: string | null;
  platform: string; scopeKind: "sites" | "akakce"; linkId: string | null; url: string | null;
  isFirst: boolean; rank: number | null; sellerCount: number | null; leaderName: string | null; leaderPrice: number | null; ourPrice: number | null;
  gapPct: number | null; changedAt: string; updatedAt: string; repriced: boolean;
  sellers: { seller: string; price: number; ship: number | null; us: boolean }[] | null;
}
/** Sıralama sekmesi: kart × (bizim site | platform) birincilik durumu (son değerlendirme). Fiyatlar KDV dahil. */
export async function getPositions(): Promise<PositionRowView[]> {
  const t = await currentTenantId(); if (!t) return [];
  const [stored, links, stores] = await Promise.all([listCompetitorPositions(t), listCompetitorLinksForTenant(t), storeSitesOf(t)]);
  const storeName = new Map(stores.map((x) => [x.id, x.name]));
  // Konumu CANLI hesapla (güncel site fiyatımız + son okunan rakip fiyatları). Kayıtlı satırlar yalnız rakip okunduğunda
  // yazıldığı için fiyatımız (kural/otomatik fiyat) değişince eskide kalıyordu. Kayıt/bildirim yok; "değişti" zamanı kayıttan.
  const storedBy = new Map(stored.map((p) => [`${p.mscId}|${p.scope}`, p]));
  const mscIds = [...new Set(links.map((l) => l.mscId).filter((x): x is string => !!x))];
  const live = await evaluatePositions(t, mscIds, { dryRun: true }).then((r) => r.states).catch(() => null);
  const nowIso = new Date().toISOString();
  const pos = live
    ? live.map((s) => {
        const old = storedBy.get(`${s.mscId}|${s.scope}`);
        return {
          ...s, leaderPrice: s.leaderPrice != null ? String(s.leaderPrice) : null, ourPrice: s.ourPrice != null ? String(s.ourPrice) : null,
          changedAt: old && old.isFirst === s.isFirst ? old.changedAt.toISOString() : nowIso,
          updatedAt: old?.updatedAt.toISOString() ?? nowIso,
        };
      })
    : stored.map((p) => ({ ...p, changedAt: p.changedAt.toISOString(), updatedAt: p.updatedAt.toISOString() }));
  const linkBy = new Map(links.map((l) => [l.linkId, l]));
  const cardBy = new Map<string, (typeof links)[number]>();
  for (const l of links) if (l.mscId && !cardBy.has(l.mscId)) cardBy.set(l.mscId, l);
  const out: PositionRowView[] = [];
  for (const p of pos) {
    const card = cardBy.get(p.mscId);
    if (!card) continue; // kartın takibi kalmamış
    const siteId = p.scope.startsWith("site:") ? p.scope.slice(5) : null;
    if (p.scope === "sites") continue; // 0203 öncesi toplu kapsam (migration siler)
    if (siteId && !storeName.has(siteId)) continue; // site pasif/silinmiş
    const link = siteId ? null : linkBy.get(p.scope);
    if (!siteId && !link) continue;
    const leader = parseFloat(p.leaderPrice ?? "") || null;
    const our = parseFloat(p.ourPrice ?? "") || null;
    const siteName = siteId ? storeName.get(siteId) ?? null : null;
    const rp = siteId ? card.repriceByChannel?.[siteId] : null;
    out.push({
      mscId: p.mscId, name: card.productName, sku: card.sku, image: card.image, scope: p.scope, siteName,
      platform: siteId ? `Rakip siteler · ${siteName}` : link!.targetName, scopeKind: siteId ? "sites" : "akakce",
      linkId: link?.linkId ?? null, url: link?.url ?? null,
      isFirst: p.isFirst, rank: p.rank, sellerCount: link?.sellerCount ?? null, leaderName: p.leaderName, leaderPrice: leader, ourPrice: our,
      gapPct: leader && our ? ((our - leader) / leader) * 100 : null,
      changedAt: p.changedAt, updatedAt: p.updatedAt,
      repriced: card.repriceByChannel ? (siteId ? !!rp : Object.keys(card.repriceByChannel).length > 0) : !!card.repricePrice && parseFloat(card.repricePrice) > 0,
      sellers: link?.offers ? link.offers.map((o) => ({ seller: o.seller, price: o.price, ship: o.ship, us: o.us })) : null,
    });
  }
  return out;
}
