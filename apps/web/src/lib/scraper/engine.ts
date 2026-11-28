import {
  getScrapeTarget, listLinksForTargetAdmin, recordObservation, setTargetHealth,
  listActiveRepricingRules, getMasterStockCard, createNotification, logScrapeEvent, recordPlatformSnapshot, listOurStoreHints,
} from "@velocity/db";
import { akakcePosition, ourSellerSet, parseAkakcePage } from "./akakce";
import { evaluatePositions } from "./positions";
import { userAgentFor, fetchHtml, fetchHtmlHeadless } from "./fetch";
import { extract, type Selectors } from "./extract";
import { compPackOf, namePack } from "./pack";
import { markRemovedOnSites } from "../msc/publishCore";
import { recomputeReprices, repriceRuleMatches } from "./repriceRun";

const selectorsOf = (t: NonNullable<Awaited<ReturnType<typeof getScrapeTarget>>>): Selectors => ({
  nameSel: t.nameSel, nameType: t.nameType,
  brandSel: t.brandSel, brandType: t.brandType, breadcrumbSel: t.breadcrumbSel, breadcrumbType: t.breadcrumbType,
  priceSel: t.priceSel, priceType: t.priceType, salePriceSel: t.salePriceSel, salePriceType: t.salePriceType,
  skuSel: t.skuSel, skuType: t.skuType, stockSel: t.stockSel, stockType: t.stockType, imageSel: t.imageSel, imageType: t.imageType,
});

/** Bir target'ın tüm linklerini (ya da yalnız linkIds'i — sitemap lastmod'u değişenler) çeker, kaydeder, repricing uygular. */
export async function runScrapeTarget(tenantId: string, targetId: string, opts: { linkIds?: string[] } = {}): Promise<{ scraped: number; repriced: number; failed: number }> {
  const t = await getScrapeTarget(tenantId, targetId);
  if (!t) return { scraped: 0, repriced: 0, failed: 0 };
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  const sels = selectorsOf(t);
  const only = opts.linkIds ? new Set(opts.linkIds) : null;
  const links = (await listLinksForTargetAdmin(targetId)).filter((l) => l.tenantId === tenantId && (!only || only.has(l.id)));
  if (t.kind === "akakce") return runAkakceTarget(tenantId, t, links, ua);
  const rules = await listActiveRepricingRules(tenantId);

  let scraped = 0, failed = 0;
  // Kart başına rakip teklifleri (paket adedi ile) — en ucuzu, BİZİM paket ölçeğine çevrildikten sonra seçilir.
  const offersByMsc = new Map<string, true>(); // bu turda fiyatı okunan (bize ait) kartlar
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
    // Liste fiyatı indirimli fiyattan DÜŞÜK okunamaz: seçici fiyat yerine "%10" gibi bir rozeti yakalamıştır → liste fiyatı = indirimli.
    if (data.salePrice != null && data.salePrice > 0 && data.price < data.salePrice) data.price = data.salePrice;
    // Sayfadan ürün adı okunduysa rakibin paket adedi onunla güncellenir ("Kalem 12'li Kutu").
    const compPack = data.name ? namePack(data.name) : compPackOf(l);
    await recordObservation(tenantId, l.id, { ...data, name: data.name, pack: data.name ? compPack : null });
    const eff = data.salePrice != null && data.salePrice > 0 ? data.salePrice : data.price;
    // Önceki gözleme göre fiyat değişimini logla (l.* recordObservation'dan önceki anlık değerlerdir).
    const prevEff = parseFloat(l.lastSalePrice ?? "") || parseFloat(l.lastPrice ?? "") || 0;
    if (prevEff > 0 && Math.abs(prevEff - eff) >= 0.01) {
      await logScrapeEvent(tenantId, { targetId, linkId: l.id, mscId: l.mscId, kind: "price_change", oldValue: prevEff, newValue: eff, message: l.url });
    }
    // Bize ait olmayan (mscId=null) linkler yalnız gözlemlenir, repricing'e girmez.
    if (l.mscId) offersByMsc.set(l.mscId, true);
  }

  // Otomatik fiyat: kartın TÜM rakiplerinin son fiyatıyla (bu çekim + diğer sitelerin son okuması) ve sitedeki GERÇEK
  // fiyatla (fiyat kuralları dahil) yeniden hesap → değişeni sitelere gönderir (bkz. repriceRun.recomputeReprices).
  let repriced = 0;
  if (offersByMsc.size) repriced = (await recomputeReprices(tenantId, [...offersByMsc.keys()], { targetId })).repriced;
  // "Rakip öne geçti": otomatik fiyattan SONRA (fiyatımız kuralla zaten indiyse kayıp sayılmaz).
  if (offersByMsc.size) await evaluatePositions(tenantId, [...offersByMsc.keys()], { targetId }).catch((e) => console.error("[positions]", (e as Error).message));

  // "Sistemden kaldırırsa kapat": rakip sayfası 404 olan ürünlerde close_on_removal kuralı varsa ürünü kapat (stok 0).
  for (const mscId of removed404) {
    const msc = await getMasterStockCard(tenantId, mscId);
    if (!msc) continue;
    const rule = rules.find((r) => r.effectType === "close_on_removal" && repriceRuleMatches(r, msc));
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Akakçe: her link bir ürün sayfası, sayfada tüm satıcılar. last_price = bizim dışımızdaki en ucuz satıcı (otomatik fiyat bunu görür);
 *  satıcı listesi + sıramız ayrıca saklanır. Sayfalar arası 1,5 sn beklenir; engel/yapı değişikliğinde zorlamayız (yalnız hata kaydı). */
async function runAkakceTarget(
  tenantId: string, t: NonNullable<Awaited<ReturnType<typeof getScrapeTarget>>>,
  links: Awaited<ReturnType<typeof listLinksForTargetAdmin>>, ua: string,
): Promise<{ scraped: number; repriced: number; failed: number }> {
  const ours = ourSellerSet([t.ourSellers, ...(await listOurStoreHints(tenantId))]);
  let scraped = 0, failed = 0, blocked = false;
  const touched = new Set<string>();
  for (const [i, l] of links.entries()) {
    if (i > 0) await sleep(1500);
    const res = await fetchHtml(l.url, ua);
    const parsed = res.ok && res.html ? parseAkakcePage(res.html, ours) : null;
    if (!parsed || !parsed.offers.length) {
      failed++;
      const reason = !res.ok ? (res.error ?? "erişim hatası") : !parsed ? "Akakçe sayfası okunamadı (sayfa yapısı değişmiş ya da erişim engellendi)" : "sayfada satıcı yok";
      if (res.error === "HTTP 403" || res.error === "HTTP 429") blocked = true;
      await recordObservation(tenantId, l.id, { price: null, salePrice: null, stock: null, brand: null, category: null, sku: null, error: reason });
      await logScrapeEvent(tenantId, { targetId: t.id, linkId: l.id, mscId: l.mscId, kind: "fetch_error", message: `${l.url} — ${reason}` });
      if (blocked) break; // engel → bu turu bırak (bot korumasını aşmaya çalışmayız)
      continue;
    }
    scraped++;
    const pos = akakcePosition(parsed);
    const leaderPrice = pos.leader?.price ?? null;
    await recordObservation(tenantId, l.id, {
      price: leaderPrice, salePrice: null, stock: pos.leader?.stock != null ? String(pos.leader.stock) : null,
      brand: null, category: parsed.category, sku: null, name: parsed.name, pack: parsed.name ? namePack(parsed.name) : null,
    });
    await recordPlatformSnapshot(tenantId, l.id, {
      offers: parsed.offers.map((o) => ({ seller: o.seller, price: o.price, ship: o.ship, stock: o.stock, badge: o.badge, us: o.us })),
      ourRank: pos.ourRank, sellerCount: pos.sellerCount, ourPlatformPrice: pos.ourPrice, leaderName: pos.leader?.seller ?? null,
    });
    const prevEff = parseFloat(l.lastPrice ?? "") || 0;
    if (leaderPrice != null && prevEff > 0 && Math.abs(prevEff - leaderPrice) >= 0.01) {
      await logScrapeEvent(tenantId, { targetId: t.id, linkId: l.id, mscId: l.mscId, kind: "price_change", oldValue: prevEff, newValue: leaderPrice, message: `Akakçe en ucuz rakip (${pos.leader?.seller ?? "?"}) — ${l.url}` });
    }
    if (l.mscId) touched.add(l.mscId);
  }
  let repriced = 0;
  if (touched.size) {
    repriced = (await recomputeReprices(tenantId, [...touched], { targetId: t.id })).repriced;
    await evaluatePositions(tenantId, [...touched], { targetId: t.id }).catch((e) => console.error("[positions]", (e as Error).message));
  }
  await setTargetHealth(tenantId, t.id, failed > 0 && scraped === 0 ? "failing" : "ok");
  await logScrapeEvent(tenantId, { targetId: t.id, kind: "run_summary", message: `Akakçe — okundu: ${scraped} · fiyat güncellendi: ${repriced} · başarısız: ${failed}${blocked ? " · Akakçe erişimi engelledi, tur durduruldu" : ""}` });
  if (blocked) await createNotification(tenantId, { level: "warning", source: "system", title: "Akakçe erişimi geçici olarak engelledi", body: "Tur durduruldu; bir sonraki zamanlı çalışmada yeniden denenecek. Çok sık çalıştırıyorsanız sıklığı azaltın.", link: "/pricing-rules/competitors?tab=targets" });
  return { scraped, repriced, failed };
}
