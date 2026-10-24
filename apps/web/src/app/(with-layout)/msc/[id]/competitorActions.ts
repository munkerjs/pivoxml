"use server";
import { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, listObservations, listScrapeTargets, getMasterStockCard, listActiveRepricingRules, type CompetitorLinkRow, type RepricingRuleRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { compPackOf, namePack, scaleToOurPack } from "@/lib/scraper/pack";

function ruleMatches(r: RepricingRuleRow, msc: { id: string; brand: string | null; category: string | null }): boolean {
  if (r.scope === "all") return true;
  if (r.scope === "product") return r.scopeValue === msc.id;
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  if (r.scope === "brand") return (msc.brand ?? "").toLocaleLowerCase("tr") === v;
  return (msc.category ?? "").toLocaleLowerCase("tr").includes(v);
}
const effectText = (t: string, v: string) => t === "close_on_removal" ? "kaldırılırsa kapat" : t === "percent_below" ? `rakip %${v} altı` : t === "percent_above" ? `rakip %${v} üstü` : t === "fixed_above" ? `rakip +${v}₺` : `rakip −${v}₺`;

export interface MscCompetitorSummary {
  ourPrice: number;
  activeRules: { name: string; effect: string }[];
  /** compPrice: BİZİM paket ölçeğine çevrilmiş (birim fiyat kıyası); rawPrice: rakibin sayfadaki fiyatı (KDV hariç), pack: rakip paket adedi. */
  ourPack: number;
  links: { id: string; url: string; targetName: string; compPrice: number | null; rawPrice: number | null; pack: number; normalized: boolean; status: "cheaper" | "expensive" | "equal" | "nodata"; lastStock: string | null; lastScrapedAt: string | null; lastError: string | null }[];
}
/** Ürün detayı özeti: bizim fiyat vs her rakip (KDV hariç) + geçerli kurallar. */
export async function getCompetitorSummary(mscId: string): Promise<MscCompetitorSummary | null> {
  const t = await currentTenantId(); if (!t) return null;
  const msc = await getMasterStockCard(t, mscId); if (!msc) return null;
  const our = mscPricingOf(msc).saleExVatTRY;
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const [links, targets, rules] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t), listActiveRepricingRules(t)]);
  const tById = new Map(targets.map((x) => [x.id, x]));
  const activeRules = rules.filter((r) => ruleMatches(r, { id: msc.id, brand: msc.brand, category: msc.category })).map((r) => ({ name: r.name, effect: effectText(r.effectType, r.effectValue) }));
  const ourPack = namePack(msc.name);
  const outLinks = links.map((l) => {
    const tgt = tById.get(l.targetId);
    const raw = parseFloat((l.lastSalePrice ?? l.lastPrice) ?? "") || 0;
    const rawExVat = raw > 0 ? (tgt?.pricesVatIncluded && vat > 0 ? raw / (1 + vat / 100) : raw) : null;
    const pack = compPackOf(l);
    const sc = rawExVat != null ? scaleToOurPack(rawExVat, pack, ourPack, our) : null;
    const compExVat = sc?.price ?? null;
    const status: MscCompetitorSummary["links"][number]["status"] = compExVat == null ? "nodata" : Math.abs(our - compExVat) < 0.01 ? "equal" : our > compExVat ? "expensive" : "cheaper";
    return { id: l.id, url: l.url, targetName: tgt?.name ?? "—", compPrice: compExVat, rawPrice: rawExVat, pack, normalized: !!sc?.normalized, status, lastStock: l.lastStock, lastScrapedAt: l.lastScrapedAt?.toISOString() ?? null, lastError: l.lastError };
  });
  return { ourPrice: our, ourPack, activeRules, links: outLinks };
}

export async function getLinks(mscId: string): Promise<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] }> {
  const t = await currentTenantId(); if (!t) return { links: [], targets: [] };
  const [links, targets] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t)]);
  return { links, targets: targets.map((x) => ({ id: x.id, name: x.name })) };
}
export async function addLink(mscId: string, targetId: string, url: string): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t || !targetId || !url.trim()) return { ok: false };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim() }); return { ok: true };
}
export async function removeLink(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteCompetitorLink(t, id); return { ok: true }; }
export async function getHistory(linkId: string): Promise<{ price: number; at: string }[]> {
  const t = await currentTenantId(); if (!t) return [];
  const obs = await listObservations(t, linkId, 30);
  return obs.map((o) => ({ price: parseFloat((o.salePrice ?? o.price) ?? "0") || 0, at: o.scrapedAt.toISOString() })).reverse();
}
