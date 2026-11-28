"use server";
import { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, listObservations, listScrapeTargets, getMasterStockCard, listActiveRepricingRules, listActivePricingRules, listSitePublicationsForMscs, type CompetitorLinkRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { toPrRules } from "@/lib/msc/publishCore";
import { repriceRuleMatches as ruleMatches, sitePricesOf } from "@/lib/scraper/repriceRun";
import { compPackOf, namePack, scaleToOurPack } from "@/lib/scraper/pack";
import { linkAppliesToSite } from "@/lib/scraper/sites";

const effectText = (t: string, v: string) => t === "close_on_removal" ? "kaldırılırsa kapat" : t === "percent_below" ? `rakip %${v} altı` : t === "percent_above" ? `rakip %${v} üstü` : t === "fixed_above" ? `rakip +${v}₺` : `rakip −${v}₺`;

export interface MscCompetitorSummary {
  /** Sitede geçen EN YÜKSEK KDV-hariç fiyat (fiyat kuralları + otomatik fiyat + ek kargo dahil). */
  ourPrice: number;
  /** Site site KDV-hariç fiyat; auto = otomatik (rakip) fiyat bu sitede fiyatı değiştiriyor. */
  sites: { name: string; price: number; auto: boolean }[];
  activeRules: { name: string; effect: string }[];
  /** compPrice: BİZİM paket ölçeğine çevrilmiş (birim fiyat kıyası); rawPrice: rakibin sayfadaki fiyatı (KDV hariç), pack: rakip paket adedi. */
  ourPack: number;
  /** 0203: status/compPrice linkin bağlı olduğu sitelerin EN YÜKSEK fiyatına göre özet; site site döküm `vsSites`'ta. */
  links: { id: string; url: string; targetName: string; compPrice: number | null; rawPrice: number | null; pack: number; normalized: boolean; status: CompStatus; lastStock: string | null; lastScrapedAt: string | null; lastError: string | null;
    siteLabel: string; vsSites: { name: string; ourPrice: number; status: CompStatus }[] }[];
}
type CompStatus = "cheaper" | "expensive" | "equal" | "nodata";
const statusOf = (our: number, comp: number | null): CompStatus => comp == null ? "nodata" : Math.abs(our - comp) < 0.01 ? "equal" : our > comp ? "expensive" : "cheaper";
/** Ürün detayı özeti: bizim fiyat vs her rakip (KDV hariç) + geçerli kurallar. */
export async function getCompetitorSummary(mscId: string): Promise<MscCompetitorSummary | null> {
  const t = await currentTenantId(); if (!t) return null;
  const msc = await getMasterStockCard(t, mscId); if (!msc) return null;
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const [links, targets, rules, pubs, prRows] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t), listActiveRepricingRules(t), listSitePublicationsForMscs(t, [mscId]), listActivePricingRules(t)]);
  const sites = sitePricesOf(msc, toPrRules(prRows), pubs);
  const our = Math.max(...sites.map((x) => x.exVat));
  const tById = new Map(targets.map((x) => [x.id, x]));
  const activeRules = rules.filter((r) => ruleMatches(r, { id: msc.id, brand: msc.brand, category: msc.category })).map((r) => ({ name: r.name, effect: effectText(r.effectType, r.effectValue) }));
  const ourPack = namePack(msc.name);
  const outLinks = links.map((l) => {
    const tgt = tById.get(l.targetId);
    const raw = parseFloat((l.lastSalePrice ?? l.lastPrice) ?? "") || 0;
    const rawExVat = raw > 0 ? (tgt?.pricesVatIncluded && vat > 0 ? raw / (1 + vat / 100) : raw) : null;
    const pack = compPackOf(l);
    // 0203: link yalnız bağlı olduğu sitelerle kıyaslanır (yayında değilse tahmini tek fiyat).
    const vs = sites.filter((x) => !x.channelId || linkAppliesToSite(l.channelIds, x.channelId));
    const ourTop = vs.length ? Math.max(...vs.map((x) => x.exVat)) : our;
    const sc = rawExVat != null ? scaleToOurPack(rawExVat, pack, ourPack, ourTop) : null;
    const compExVat = sc?.price ?? null;
    const siteLabel = l.channelIds?.length ? pubs.filter((p) => l.channelIds.includes(p.channelId)).map((p) => p.channelName).join(", ") || "Yayında olmadığı siteler" : "Tüm siteler";
    return {
      id: l.id, url: l.url, targetName: tgt?.name ?? "—", compPrice: compExVat, rawPrice: rawExVat, pack, normalized: !!sc?.normalized, status: statusOf(ourTop, compExVat),
      lastStock: l.lastStock, lastScrapedAt: l.lastScrapedAt?.toISOString() ?? null, lastError: l.lastError,
      siteLabel, vsSites: vs.filter((x) => x.channelId).map((x) => ({ name: x.name, ourPrice: x.exVat, status: statusOf(x.exVat, compExVat) })),
    };
  });
  return { ourPrice: our, sites: sites.map((x) => ({ name: x.name, price: x.exVat, auto: Math.abs(x.exVat - x.baseExVat) > 0.004 })), ourPack, activeRules, links: outLinks };
}

export async function getLinks(mscId: string): Promise<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] }> {
  const t = await currentTenantId(); if (!t) return { links: [], targets: [] };
  const [links, targets] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t)]);
  return { links, targets: targets.map((x) => ({ id: x.id, name: x.name })) };
}
/** channelIds: kıyaslanacak sitelerimiz (boş = tüm siteler). */
export async function addLink(mscId: string, targetId: string, url: string, channelIds: string[] = []): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t || !targetId || !url.trim()) return { ok: false };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim(), channelIds }); return { ok: true };
}
export async function removeLink(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteCompetitorLink(t, id); return { ok: true }; }
export async function getHistory(linkId: string): Promise<{ price: number; at: string }[]> {
  const t = await currentTenantId(); if (!t) return [];
  const obs = await listObservations(t, linkId, 30);
  return obs.map((o) => ({ price: parseFloat((o.salePrice ?? o.price) ?? "0") || 0, at: o.scrapedAt.toISOString() })).reverse();
}
