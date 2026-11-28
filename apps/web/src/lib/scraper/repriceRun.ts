// Otomatik fiyat (repricing) — kartın TÜM rakip linklerinin son okunan fiyatıyla yeniden hesap. Rakip çekimi (engine), otomatik fiyat
// kuralı ekleme/değiştirme, fiyat kuralı ve kart kaydı bunu çağırır → fiyat bir sonraki çekimi beklemeden güncellenir.
// Worker'dan da çağrılır: göreli import (tsx `@/` çözmez).
import {
  listActiveRepricingRules, listActivePricingRules, listMscsByIdsOrSkus, listRepriceLinks, listSitePublicationsForMscs, listTrackedMscIds,
  setMscRepriceSites, logScrapeEvent, type RepricingRuleRow, type MscRow,
} from "@velocity/db";
import { decideReprice, type RepriceEffectType } from "./reprice";
import { applySiteReprice, buildRepriceMap, linkAppliesToSite, sameRepriceMap, type RepriceMode } from "./sites";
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
  const chansBy = new Map<string, { id: string; name: string }[]>();
  for (const p of pubs) chansBy.set(p.mscId, [...(chansBy.get(p.mscId) ?? []), { id: p.channelId, name: p.channelName }]);
  const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  for (const msc of cards as MscRow[]) {
    if (msc.deletedAt) continue;
    out.checked++;
    const rule = rules.find((r) => r.effectType !== "close_on_removal" && repriceRuleMatches(r, msc));
    const hadPrice = parseFloat(msc.repricePrice ?? "") || 0;
    const hadMap = msc.repriceByChannel ?? null;
    const mLinks = linksBy.get(msc.id) ?? [];
    // Olay kaydı bir rakip siteye bağlıdır: çekimden geliyorsa o site, değilse kartın ilk linkinin sitesi.
    const evTarget = opts.targetId ?? mLinks[0]?.targetId ?? null;
    const decisions: { channelId: string; price: number | null; mode: RepriceMode | null }[] = [];
    const info: string[] = [];
    if (rule) {
      const vat = parseFloat(msc.vatRate ?? "") || 0;
      const pricing = mscPricingOf(msc);
      const base = pricing.saleExVatTRY;
      const ruleIn = { effectType: rule.effectType as RepriceEffectType, effectValue: parseFloat(rule.effectValue) || 0, minMarginPct: parseFloat(rule.minMarginPct) || 0 };
      let ignored = 0;
      // 0203 SİTE BAZLI: her site kendi fiyatıyla (baz + o sitenin fiyat kuralları; otomatik fiyat hariç) YALNIZ o siteye bağlı
      // rakiplerle (channel_ids boş = tüm siteler) kıyaslanır. Yayında olmayan karta otomatik fiyat yazılmaz.
      for (const ch of chansBy.get(msc.id) ?? []) {
        const offers = mLinks
          .filter((l) => !l.lastError && linkAppliesToSite(l.channelIds, ch.id))
          .map((l) => {
            const raw = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
            return { exVat: raw > 0 && l.pricesVatIncluded && vat > 0 ? raw / (1 + vat / 100) : raw, pack: compPackOf({ ...l, url: "" }), label: l.targetName };
          });
        if (!offers.length) { decisions.push({ channelId: ch.id, price: null, mode: null }); continue; }
        const d = decideReprice({
          offers, ourPack: namePack(msc.name), sitePrices: [applyPricingRules(base, prCtx(msc), prRules, ch.id).finalExVat],
          extraShipping: parseFloat(msc.extraShipping ?? "") || 0, netCostTRY: pricing.netCostTRY, rule: ruleIn,
        });
        ignored += d.ignored;
        decisions.push({ channelId: ch.id, price: d.price, mode: d.mode });
        if (d.competitor != null) info.push(`${ch.name}: ${d.price != null ? `${tl(d.price)} ₺` : "normal fiyat"} (en ucuz rakip ${tl(d.competitor)} ₺, site fiyatı ${tl(d.current)} ₺)`);
      }
      if (ignored && opts.targetId) { // yalnız çekimde uyar (kural kaydında tekrar tekrar yazmasın)
        await logScrapeEvent(tenantId, { targetId: opts.targetId, mscId: msc.id, kind: "selector_miss", message: `${msc.name} — ${ignored} rakip fiyatı mantıksız düşük okundu, yok sayıldı (seçiciyi kontrol edin)` }).catch(() => {});
      }
    }
    const next = buildRepriceMap(decisions);
    const ruleId = next.map ? rule?.id ?? null : null;
    // Eski tek fiyatlı kart (harita yok + reprice_price dolu) ilk hesapta site bazlıya geçer.
    const same = hadMap
      ? sameRepriceMap(hadMap, next.map) && (!next.map || msc.repriceRuleId === ruleId)
      : !next.map && hadPrice <= 0;
    if (same) continue;
    await setMscRepriceSites(tenantId, msc.id, { map: next.map, summary: next.summary, mode: next.mode, ruleId });
    out.changed++;
    if (next.map) out.repriced++; else out.reverted++;
    if (evTarget && opts.log !== false) {
      const detail = info.length ? ` — ${info.join("; ")} · KDV hariç` : "";
      await logScrapeEvent(tenantId, {
        targetId: evTarget, mscId: msc.id, kind: "repriced", oldValue: hadPrice || null, newValue: next.summary,
        message: next.map
          ? `${msc.name} — kural: ${rule?.name}${detail}`
          : `${msc.name} — otomatik fiyat kaldırıldı, normal fiyata dönüldü${rule ? detail : " (uyan aktif kural yok)"}`,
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
    const eff = applySiteReprice(msc, s.channelId || null, ruled); // 0203: o sitenin otomatik fiyatı
    return { channelId: s.channelId, name: s.channelName, exVat: eff + ship, baseExVat: ruled + ship };
  });
}
