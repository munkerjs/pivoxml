import {
  getScrapeTarget, listLinksForTargetAdmin, recordObservation, setTargetHealth,
  listActiveRepricingRules, setMscReprice, getMasterStockCard, createNotification, logScrapeEvent, type RepricingRuleRow,
} from "@velocity/db";
import { userAgentFor, fetchHtml, fetchHtmlHeadless } from "./fetch";
import { extract, type Selectors } from "./extract";
import { computeReprice } from "./reprice";
import { mscPricingOf, syncPublishedPricesFor, markRemovedOnSites } from "../msc/publishCore";

const selectorsOf = (t: NonNullable<Awaited<ReturnType<typeof getScrapeTarget>>>): Selectors => ({
  nameSel: t.nameSel, nameType: t.nameType,
  brandSel: t.brandSel, brandType: t.brandType, breadcrumbSel: t.breadcrumbSel, breadcrumbType: t.breadcrumbType,
  priceSel: t.priceSel, priceType: t.priceType, salePriceSel: t.salePriceSel, salePriceType: t.salePriceType,
  skuSel: t.skuSel, skuType: t.skuType, stockSel: t.stockSel, stockType: t.stockType,
});

function ruleMatches(r: RepricingRuleRow, msc: { id: string; brand: string | null; category: string | null }): boolean {
  if (r.scope === "all") return true;
  if (r.scope === "product") return r.scopeValue === msc.id;
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  if (r.scope === "brand") return (msc.brand ?? "").toLocaleLowerCase("tr") === v;
  return (msc.category ?? "").toLocaleLowerCase("tr").includes(v);
}

/** Bir target'ın tüm linklerini (ya da yalnız linkIds'i — sitemap lastmod'u değişenler) çeker, kaydeder, repricing uygular. */
export async function runScrapeTarget(tenantId: string, targetId: string, opts: { linkIds?: string[] } = {}): Promise<{ scraped: number; repriced: number; failed: number }> {
  const t = await getScrapeTarget(tenantId, targetId);
  if (!t) return { scraped: 0, repriced: 0, failed: 0 };
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  const sels = selectorsOf(t);
  const only = opts.linkIds ? new Set(opts.linkIds) : null;
  const links = (await listLinksForTargetAdmin(targetId)).filter((l) => l.tenantId === tenantId && (!only || only.has(l.id)));
  const rules = await listActiveRepricingRules(tenantId);

  let scraped = 0, repriced = 0, failed = 0;
  const bestByMsc = new Map<string, number>();
  const removed404 = new Set<string>(); // rakip sayfası 404 → "kaldırılırsa kapat" adayları

  for (const l of links) {
    let res = await fetchHtml(l.url, ua);
    let data = res.ok && res.html ? extract(res.html, sels) : null;
    if (!data || data.price == null) {
      const hd = await fetchHtmlHeadless(l.url, ua);
      if (hd.ok && hd.html) { res = hd; data = extract(hd.html, sels); }
    }
    if (!res.ok || !data || data.price == null) {
      failed++;
      // Erişim hatası mı yoksa selector eşleşmedi mi? — teşhis için ayır.
      const fetchFailed = !res.ok;
      const reason = fetchFailed ? (res.error ?? "erişim hatası") : "sayfa açıldı ama fiyat selector'ı eşleşmedi";
      if (l.mscId && (res.error ?? "").includes("404")) removed404.add(l.mscId); // sayfa kaldırılmış → aday (yalnız bize ait ürün)
      await recordObservation(tenantId, l.id, { price: null, salePrice: null, stock: null, brand: null, category: null, sku: null, error: reason });
      await logScrapeEvent(tenantId, { targetId, linkId: l.id, mscId: l.mscId, kind: fetchFailed ? "fetch_error" : "selector_miss", message: `${l.url} — ${reason}` });
      continue;
    }
    scraped++;
    await recordObservation(tenantId, l.id, data);
    const eff = data.salePrice != null && data.salePrice > 0 ? data.salePrice : data.price;
    // Önceki gözleme göre fiyat değişimini logla (l.* recordObservation'dan önceki anlık değerlerdir).
    const prevEff = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
    if (prevEff > 0 && Math.abs(prevEff - eff) >= 0.01) {
      await logScrapeEvent(tenantId, { targetId, linkId: l.id, mscId: l.mscId, kind: "price_change", oldValue: prevEff, newValue: eff, message: l.url });
    }
    // Bize ait olmayan (mscId=null) linkler yalnız gözlemlenir, repricing'e girmez.
    if (l.mscId) {
      const prev = bestByMsc.get(l.mscId);
      if (prev == null || eff < prev) bestByMsc.set(l.mscId, eff);
    }
  }

  for (const [mscId, comp] of bestByMsc) {
    const msc = await getMasterStockCard(tenantId, mscId);
    if (!msc) continue;
    // close_on_removal fiyat kuralı değil → fiyatlandırmada atla.
    const rule = rules.find((r) => r.effectType !== "close_on_removal" && ruleMatches(r, msc));
    if (!rule) {
      // Ürün artık HİÇBİR aktif fiyat kuralına girmiyor (kuralın kapsamı/markası değişti) ama eski reprice
      // override'ı duruyor → temizle + siteyi baz fiyata geri çek. clearOrphanReprices bunu YAKALAMAZ:
      // ürünün eski kuralı hâlâ aktif olduğundan (yalnız kapsam dışı kaldı) orphan sayılmıyor.
      if ((parseFloat(msc.repricePrice ?? "") || 0) > 0) {
        await setMscReprice(tenantId, mscId, null, null);
        await syncPublishedPricesFor(tenantId, mscId, "reprice");
      }
      continue;
    }
    const pricing = mscPricingOf(msc);
    // Rakip fiyatını KDV-HARİÇ'e normalize et: site KDV dahil yayınlıyorsa çıkar (bizim currentSalePrice de KDV hariç).
    const vat = parseFloat(msc.vatRate ?? "") || 0;
    const compExVat = t.pricesVatIncluded && vat > 0 ? comp / (1 + vat / 100) : comp;
    const newPrice = computeReprice({
      competitorEffective: compExVat, netCostTRY: pricing.netCostTRY, currentSalePrice: pricing.saleExVatTRY,
      effectType: rule.effectType, effectValue: parseFloat(rule.effectValue) || 0, minMarginPct: parseFloat(rule.minMarginPct) || 0,
    });
    // Önceki override — null'a dönerken (rakip zam yaptı → computeReprice null) siteyi baz fiyata
    // GERİ ÇEKMEK için gerekli. Eskiden syncPublishedPricesFor yalnız newPrice!=null'da çağrılıyor,
    // override temizlense de site eski (düşük) repriced fiyatta TAKILI kalıyordu.
    const hadReprice = (parseFloat(msc.repricePrice ?? "") || 0) > 0;
    await setMscReprice(tenantId, mscId, newPrice, newPrice != null ? rule.id : null);
    if (newPrice != null) {
      repriced++;
      await logScrapeEvent(tenantId, {
        targetId, mscId, kind: "repriced", oldValue: pricing.saleExVatTRY, newValue: newPrice,
        message: `${msc.name ?? mscId} — kural: ${rule.name} (rakip ${compExVat.toFixed(2)} ₺ KDV hariç)`,
      });
    }
    // Fiyat gerçekten değiştiyse siteyi güncelle: yeni repriced fiyat VEYA override kalkıp baz fiyata dönüş.
    if (newPrice != null || hadReprice) await syncPublishedPricesFor(tenantId, mscId, "reprice");
  }

  // "Sistemden kaldırırsa kapat": rakip sayfası 404 olan ürünlerde close_on_removal kuralı varsa ürünü kapat (stok 0).
  for (const mscId of removed404) {
    const msc = await getMasterStockCard(tenantId, mscId);
    if (!msc) continue;
    const rule = rules.find((r) => r.effectType === "close_on_removal" && ruleMatches(r, msc));
    if (!rule) continue;
    await markRemovedOnSites(tenantId, mscId);
    await logScrapeEvent(tenantId, { targetId, mscId, kind: "repriced", message: `${msc.name ?? mscId} — rakip sayfası 404; "${rule.name}" kuralıyla ürün kapatıldı (stok 0).` });
    await createNotification(tenantId, { level: "warning", source: "system", title: `Ürün kapatıldı: ${msc.name}`, body: "Rakip sayfası kaldırıldığı (404) için 'kaldırılırsa kapat' kuralıyla stok sıfırlandı. 404 Monitörü'nden görebilirsiniz." });
  }

  await setTargetHealth(tenantId, targetId, failed > 0 && scraped === 0 ? "failing" : "ok");
  await logScrapeEvent(tenantId, { targetId, kind: "run_summary", message: `Çekildi: ${scraped} · fiyat güncellendi: ${repriced} · başarısız: ${failed}` });
  if (failed > 0) await createNotification(tenantId, { level: "warning", source: "system", title: `Rakip çekimi: ${failed} link başarısız — ${t.name}`, body: "Selector'lar veya erişim kontrol edilmeli. Rakip Fiyat Takibi." });
  return { scraped, repriced, failed };
}
