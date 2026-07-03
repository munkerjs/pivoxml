import {
  getScrapeTarget, listLinksForTargetAdmin, recordObservation, setTargetHealth,
  listActiveRepricingRules, setMscReprice, getMasterStockCard, createNotification, type RepricingRuleRow,
} from "@velocity/db";
import { userAgentFor, fetchHtml, fetchHtmlHeadless } from "./fetch";
import { extract, type Selectors } from "./extract";
import { computeReprice } from "./reprice";
import { mscPricingOf, syncPublishedPricesFor } from "../msc/publishCore";

const selectorsOf = (t: NonNullable<Awaited<ReturnType<typeof getScrapeTarget>>>): Selectors => ({
  nameSel: t.nameSel, nameType: t.nameType,
  brandSel: t.brandSel, brandType: t.brandType, breadcrumbSel: t.breadcrumbSel, breadcrumbType: t.breadcrumbType,
  priceSel: t.priceSel, priceType: t.priceType, salePriceSel: t.salePriceSel, salePriceType: t.salePriceType,
  skuSel: t.skuSel, skuType: t.skuType, stockSel: t.stockSel, stockType: t.stockType,
});

function ruleMatches(r: RepricingRuleRow, msc: { brand: string | null; category: string | null }): boolean {
  if (r.scope === "all") return true;
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  if (r.scope === "brand") return (msc.brand ?? "").toLocaleLowerCase("tr") === v;
  return (msc.category ?? "").toLocaleLowerCase("tr").includes(v);
}

/** Bir target'ın tüm linklerini çeker, kaydeder, repricing uygular. */
export async function runScrapeTarget(tenantId: string, targetId: string): Promise<{ scraped: number; repriced: number; failed: number }> {
  const t = await getScrapeTarget(tenantId, targetId);
  if (!t) return { scraped: 0, repriced: 0, failed: 0 };
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  const sels = selectorsOf(t);
  const links = (await listLinksForTargetAdmin(targetId)).filter((l) => l.tenantId === tenantId);
  const rules = await listActiveRepricingRules(tenantId);

  let scraped = 0, repriced = 0, failed = 0;
  const bestByMsc = new Map<string, number>();

  for (const l of links) {
    let res = await fetchHtml(l.url, ua);
    let data = res.ok && res.html ? extract(res.html, sels) : null;
    if (!data || data.price == null) {
      const hd = await fetchHtmlHeadless(l.url, ua);
      if (hd.ok && hd.html) { res = hd; data = extract(hd.html, sels); }
    }
    if (!res.ok || !data || data.price == null) {
      failed++; await recordObservation(tenantId, l.id, { price: null, salePrice: null, stock: null, brand: null, category: null, sku: null, error: res.error ?? "fiyat yakalanamadı" });
      continue;
    }
    scraped++;
    await recordObservation(tenantId, l.id, data);
    const eff = data.salePrice != null && data.salePrice > 0 ? data.salePrice : data.price;
    const prev = bestByMsc.get(l.mscId);
    if (prev == null || eff < prev) bestByMsc.set(l.mscId, eff);
  }

  for (const [mscId, comp] of bestByMsc) {
    const msc = await getMasterStockCard(tenantId, mscId);
    if (!msc) continue;
    const rule = rules.find((r) => ruleMatches(r, msc));
    if (!rule) continue;
    const pricing = mscPricingOf(msc);
    // Rakip fiyatını KDV-HARİÇ'e normalize et: site KDV dahil yayınlıyorsa çıkar (bizim currentSalePrice de KDV hariç).
    const vat = parseFloat(msc.vatRate ?? "") || 0;
    const compExVat = t.pricesVatIncluded && vat > 0 ? comp / (1 + vat / 100) : comp;
    const newPrice = computeReprice({
      competitorEffective: compExVat, netCostTRY: pricing.netCostTRY, currentSalePrice: pricing.saleExVatTRY,
      effectType: rule.effectType, effectValue: parseFloat(rule.effectValue) || 0, minMarginPct: parseFloat(rule.minMarginPct) || 0,
    });
    await setMscReprice(tenantId, mscId, newPrice, newPrice != null ? rule.id : null);
    if (newPrice != null) { repriced++; await syncPublishedPricesFor(tenantId, mscId); }
  }

  await setTargetHealth(tenantId, targetId, failed > 0 && scraped === 0 ? "failing" : "ok");
  if (failed > 0) await createNotification(tenantId, { level: "warning", source: "system", title: `Rakip çekimi: ${failed} link başarısız — ${t.name}`, body: "Selector'lar veya erişim kontrol edilmeli. Rakip Fiyat Takibi." });
  return { scraped, repriced, failed };
}
