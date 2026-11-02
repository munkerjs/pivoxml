// Otomatik fiyat (repricing) — kartın TÜM rakip linklerinin son okunan fiyatıyla yeniden hesap. Rakip çekimi (engine), otomatik fiyat
// kuralı ekleme/değiştirme, fiyat kuralı ve kart kaydı bunu çağırır → fiyat bir sonraki çekimi beklemeden güncellenir.
// Worker'dan da çağrılır: göreli import (tsx `@/` çözmez).
import {
  listActiveRepricingRules, listActivePricingRules, listMscsByIdsOrSkus, listRepriceLinks, listSitePublicationsForMscs, listTrackedMscIds,
  setMscReprice, logScrapeEvent, type RepricingRuleRow, type MscRow,
} from "@velocity/db";
import { decideReprice, type RepriceEffectType } from "./reprice";
import { compPackOf, namePack } from "./pack";
import { applyPricingRules } from "../msc/pricingRules";
import { mscPricingOf, prCtx, toPrRules, syncPublishedPricesFor } from "../msc/publishCore";

/** Motorla aynı kapsam: tek ürün / marka (tam ad) / kategori (içerir) / tümü. close_on_removal fiyat kuralı değildir. */
export function repriceRuleMatches(r: Pick<RepricingRuleRow, "scope" | "scopeValue">, msc: { id: string; brand: string | null; category: string | null }): boolean {
  if (r.scope === "all") return true;
  if (r.scope === "product") return r.scopeValue === msc.id;
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  if (r.scope === "brand") return (msc.brand ?? "").toLocaleLowerCase("tr") === v;
  return (msc.category ?? "").toLocaleLowerCase("tr").includes(v);
}

export interface RepriceRunResult { checked: number; changed: number; repriced: number; reverted: number }

/**
 * Verilen kartların (yoksa takipteki tüm kartların) otomatik fiyatını rakiplerin SON okunan fiyatlarıyla yeniden hesaplar.
 * Fiyat değiştiyse karta yazar ve sitelere gönderir. Hata/okunamayan link (lastError) teklif sayılmaz.
 */
export async function recomputeReprices(tenantId: string, mscIds?: string[], opts: { targetId?: string; log?: boolean } = {}): Promise<RepriceRunResult> {
  const ids = [...new Set(mscIds ?? (await listTrackedMscIds(tenantId)))];
  const out: RepriceRunResult = { checked: 0, changed: 0, repriced: 0, reverted: 0 };
  if (!ids.length) return out;
  const [cards, links, pubs, rules, prRows] = await Promise.all([
    listMscsByIdsOrSkus(tenantId, ids, []), listRepriceLinks(tenantId, ids), listSitePublicationsForMscs(tenantId, ids),
    listActiveRepricingRules(tenantId), listActivePricingRules(tenantId),
  ]);
  const prRules = toPrRules(prRows);
  const linksBy = new Map<string, typeof links>();
  for (const l of links) linksBy.set(l.mscId, [...(linksBy.get(l.mscId) ?? []), l]);
  const chansBy = new Map<string, string[]>();
  for (const p of pubs) chansBy.set(p.mscId, [...(chansBy.get(p.mscId) ?? []), p.channelId]);

  for (const msc of cards as MscRow[]) {
    if (msc.deletedAt) continue;
    out.checked++;
    const rule = rules.find((r) => r.effectType !== "close_on_removal" && repriceRuleMatches(r, msc));
    const hadPrice = parseFloat(msc.repricePrice ?? "") || 0;
    const hadMode = msc.repriceMode ?? null;
    let next: { price: number | null; mode: "ceiling" | "exact" | null; ruleId: string | null } = { price: null, mode: null, ruleId: null };
    let info = "";
    // Olay kaydı bir rakip siteye bağlıdır: çekimden geliyorsa o site, değilse kartın ilk linkinin sitesi.
    const evTarget = opts.targetId ?? linksBy.get(msc.id)?.[0]?.targetId ?? null;
    if (rule) {
      const vat = parseFloat(msc.vatRate ?? "") || 0;
      const pricing = mscPricingOf(msc);
      const base = pricing.saleExVatTRY;
      const chans = chansBy.get(msc.id) ?? [];
      // Sitede GERÇEKTE geçen fiyat: baz + o sitenin fiyat kuralları (otomatik fiyat hariç). Yayında değilse tüm-site kuralları.
      const sitePrices = chans.length
        ? chans.map((ch) => applyPricingRules(base, prCtx(msc), prRules, ch).finalExVat)
        : [applyPricingRules(base, prCtx(msc), prRules, null).finalExVat];
      const offers = (linksBy.get(msc.id) ?? [])
        .filter((l) => !l.lastError)
        .map((l) => {
          const raw = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
          return { exVat: raw > 0 && l.pricesVatIncluded && vat > 0 ? raw / (1 + vat / 100) : raw, pack: compPackOf({ ...l, url: "" }), label: l.targetName };
        });
      const d = decideReprice({
        offers, ourPack: namePack(msc.name), sitePrices, extraShipping: parseFloat(msc.extraShipping ?? "") || 0, netCostTRY: pricing.netCostTRY,
        rule: { effectType: rule.effectType as RepriceEffectType, effectValue: parseFloat(rule.effectValue) || 0, minMarginPct: parseFloat(rule.minMarginPct) || 0 },
      });
      next = { price: d.price, mode: d.mode, ruleId: d.price != null ? rule.id : null };
      info = d.competitor != null ? ` (en ucuz rakip ${d.competitor.toFixed(2)} ₺, bizim en yüksek site fiyatı ${d.current.toFixed(2)} ₺, KDV hariç)` : "";
      if (d.ignored && opts.targetId) { // yalnız çekimde uyar (kural kaydında tekrar tekrar yazmasın)
        await logScrapeEvent(tenantId, { targetId: opts.targetId, mscId: msc.id, kind: "selector_miss", message: `${msc.name} — ${d.ignored} rakip fiyatı mantıksız düşük okundu, yok sayıldı (seçiciyi kontrol edin)` }).catch(() => {});
      }
    }
    const same = Math.abs((next.price ?? 0) - hadPrice) < 0.005 && (next.price == null || (hadMode ?? "exact") === next.mode) && (next.price == null || msc.repriceRuleId === next.ruleId);
    if (same) continue;
    await setMscReprice(tenantId, msc.id, next.price, next.ruleId, next.mode);
    out.changed++;
    if (next.price != null) out.repriced++; else out.reverted++;
    if (evTarget && opts.log !== false) {
      await logScrapeEvent(tenantId, {
        targetId: evTarget, mscId: msc.id, kind: "repriced", oldValue: hadPrice || null, newValue: next.price,
        message: next.price != null
          ? `${msc.name} — kural: ${rule?.name}${info}`
          : `${msc.name} — otomatik fiyat kaldırıldı, normal fiyata dönüldü${rule ? info : " (uyan aktif kural yok)"}`,
      }).catch(() => {});
    }
    try { await syncPublishedPricesFor(tenantId, msc.id, "reprice"); } catch { /* drain sonraki turda toparlar */ }
  }
  return out;
}

export interface SitePrice { channelId: string; name: string; /** Sitede geçen KDV-hariç fiyat (otomatik fiyat + ek kargo dahil). */ exVat: number; /** Otomatik fiyat OLMASAYDI (baz + site kuralları + ek kargo). */ baseExVat: number }
/** Kartın her sitedeki gerçek fiyatı (publishCore.channelExVatPrice ile birebir) — ekranlar "bizim fiyat"ı buradan gösterir.
 *  Yayında olduğu site yoksa tek satır: tüm-site kurallarıyla tahmini fiyat (channelId ""). */
export function sitePricesOf(msc: MscRow, prRules: ReturnType<typeof toPrRules>, sites: { channelId: string; channelName: string }[]): SitePrice[] {
  const ship = parseFloat(msc.extraShipping ?? "") || 0;
  const base = mscPricingOf(msc).saleExVatTRY;
  const list = sites.length ? sites : [{ channelId: "", channelName: "Yayında değil" }];
  return list.map((s) => {
    const ruled = applyPricingRules(base, prCtx(msc), prRules, s.channelId || null).finalExVat;
    const rp = parseFloat(msc.repricePrice ?? "") || 0;
    const eff = rp > 0 ? (msc.repriceMode === "ceiling" ? Math.min(rp, ruled) : rp) : ruled;
    return { channelId: s.channelId, name: s.channelName, exVat: eff + ship, baseExVat: ruled + ship };
  });
}
