"use server";
import * as cron from "cron-parser";
import {
  listScrapeTargets, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget,
  listRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, clearOrphanReprices, listScrapeEvents, deleteScrapeEvents, clearScrapeEvents, getBrandCategoryFacets,
  listCompetitorLinksForTenant, getMasterStockCard, searchMscBySku, addCompetitorLink, deleteCompetitorLink, updateCompetitorLink,
  getTenantLimit, countTrackedProducts, isMscTracked,
  type ScrapeTargetRow, type ScrapeTargetInput, type RepricingRuleRow, type RepricingRuleInput, type ScrapeEventRow, type BrandCategoryFacets, type MscSkuHit,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueScrape } from "@/lib/scraper/queue";
import { mscPricingOf, syncManyPublished } from "@/lib/msc/publishCore";

export async function getTargets(): Promise<ScrapeTargetRow[]> { const t = await currentTenantId(); return t ? listScrapeTargets(t) : []; }
export async function saveTarget(id: string | null, input: ScrapeTargetInput & { name: string }): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  if (id) await updateScrapeTarget(t, id, input); else await createScrapeTarget(t, input); return { ok: true };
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
  return { ok: true };
}
export async function removeRule(id: string): Promise<{ ok: boolean; reverted?: number }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  const { affectedMscIds } = await deleteRepricingRule(t, id); // kuralı sil + reprice override'larını temizle
  // Etkilenen ürünler baz fiyata döndü → güncel fiyatı kanallara gönder (aksi halde site eski repriced fiyatta kalır).
  if (affectedMscIds.length) { try { await syncManyPublished(t, affectedMscIds, "manual"); } catch { /* senkron sonraki turda toparlar */ } }
  return { ok: true, reverted: affectedMscIds.length };
}

/** Eski silmelerden kalan "yetim" reprice override'larını temizler (kuralı silinmiş ürünler baz fiyata döner + kanallara gönderilir). */
export async function fixOrphanReprices(): Promise<{ ok: boolean; reverted?: number }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  const { affectedMscIds } = await clearOrphanReprices(t);
  if (affectedMscIds.length) { try { await syncManyPublished(t, affectedMscIds, "manual"); } catch { /* sonraki turda toparlar */ } }
  return { ok: true, reverted: affectedMscIds.length };
}
export async function getScopeFacets(): Promise<BrandCategoryFacets> { const t = await currentTenantId(); return t ? getBrandCategoryFacets(t) : { brands: [], categories: [] }; }

/** Takip ekranından ürün arama (isim/SKU) — rakip link eklerken ürün seçmek için. */
export async function searchProducts(q: string): Promise<MscSkuHit[]> {
  const t = await currentTenantId();
  return t && q.trim().length >= 2 ? searchMscBySku(t, q.trim(), 15) : [];
}
/** Takip ekranından rakip link ekle. mscId null → bize ait olmayan ürün (title zorunlu, sadece takip). */
export async function addTrackingLink(mscId: string | null, title: string | null, targetId: string, url: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!targetId || !url.trim()) return { ok: false, error: "Rakip site ve URL gerekli." };
  if (!mscId && !(title ?? "").trim()) return { ok: false, error: "Bir ürün seçin ya da takip adı girin." };
  const limitErr = await checkTrackLimit(t, mscId);
  if (limitErr) return { ok: false, error: limitErr };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim(), title: mscId ? null : (title ?? "").trim() });
  return { ok: true };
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
export async function editTrackingLink(linkId: string, url: string, title: string | null | undefined): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!url.trim()) return { ok: false, error: "URL gerekli." };
  await updateCompetitorLink(t, linkId, { url: url.trim(), title: title === undefined ? undefined : (title?.trim() || null) });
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
export async function createProductRule(mscId: string, productName: string, kind: "below" | "above" | "close", percent: number): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  const effectType = kind === "below" ? "percent_below" : kind === "above" ? "percent_above" : "close_on_removal";
  const name = kind === "below" ? `${productName} — rakip %${percent} altı` : kind === "above" ? `${productName} — rakip %${percent} üstü` : `${productName} — kaldırılırsa kapat`;
  await createRepricingRule(t, { name, scope: "product", scopeValue: mscId, effectType, effectValue: String(kind === "close" ? 0 : percent || 0), minMarginPct: "10", isActive: true });
  return { ok: true };
}

export interface CompareRow {
  linkId: string; mscId: string | null; productName: string; sku: string | null; targetName: string; url: string;
  ourPrice: number | null; compPrice: number | null; diff: number | null; diffPct: number | null;
  status: "cheaper" | "expensive" | "equal" | "nodata" | "external"; lastScrapedAt: string | null; lastError: string | null;
}
/** Takip edilen ürünler: bizim fiyat (KDV hariç) vs rakip (KDV hariç normalize) + fark/durum.
 *  mscId=null (bize ait olmayan) → karşılaştırma yok, yalnız rakip fiyatı gösterilir (status "external"). */
export async function getCompetitorComparison(): Promise<CompareRow[]> {
  const t = await currentTenantId(); if (!t) return [];
  const links = await listCompetitorLinksForTenant(t);
  const priceCache = new Map<string, number>();
  const out: CompareRow[] = [];
  for (const l of links) {
    const compRaw = parseFloat(l.lastSalePrice ?? l.lastPrice ?? "") || 0;
    if (!l.mscId) {
      // Bize ait değil: karşılaştırma yok. Rakip fiyatını ham gösteririz (KDV normalizasyonu için ürünümüz yok).
      out.push({ linkId: l.linkId, mscId: null, productName: l.productName, sku: null, targetName: l.targetName, url: l.url, ourPrice: null, compPrice: compRaw > 0 ? compRaw : null, diff: null, diffPct: null, status: "external", lastScrapedAt: l.lastScrapedAt?.toISOString() ?? null, lastError: l.lastError });
      continue;
    }
    let ourEx = priceCache.get(l.mscId);
    if (ourEx === undefined) { const msc = await getMasterStockCard(t, l.mscId); ourEx = msc ? mscPricingOf(msc).saleExVatTRY : 0; priceCache.set(l.mscId, ourEx); }
    const vat = parseFloat(l.vatRate ?? "") || 0;
    // KDV DAHİL göster (kullanıcı sezgisiyle uyumlu). Rakip KDV dahil çekiliyorsa raw zaten dahil; değilse KDV ekle.
    const ourInc = ourEx * (1 + vat / 100);
    const compInc = compRaw > 0 ? (l.pricesVatIncluded ? compRaw : compRaw * (1 + vat / 100)) : null;
    const diff = compInc != null ? ourInc - compInc : null; // + = biz pahalıyız
    const diffPct = compInc != null && compInc > 0 ? (diff! / compInc) * 100 : null;
    const status: CompareRow["status"] = compInc == null ? "nodata" : Math.abs(diff!) < 0.01 ? "equal" : diff! > 0 ? "expensive" : "cheaper";
    out.push({ linkId: l.linkId, mscId: l.mscId, productName: l.productName, sku: l.sku, targetName: l.targetName, url: l.url, ourPrice: ourInc, compPrice: compInc, diff, diffPct, status, lastScrapedAt: l.lastScrapedAt?.toISOString() ?? null, lastError: l.lastError });
  }
  return out;
}
