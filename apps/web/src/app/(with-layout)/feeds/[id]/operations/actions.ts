"use server";
import {
  tenantHasModule, getLatestFeedRun, getLastSuccessfulReadCount, requestCancelLatestRun, type FeedRunRow,
  getFeed, getFeedAuthPassword, listMappings, getRulesWithConditions, getTcmbRates, getSupplier,
  diagnoseProduct, mapProduct, getFeedProductFormatOverrides, normalizeVatRate, productFieldLabel, ACTION_TYPES, type DiagnoseResult,
  getFeedProductTabCounts, listPublishedMscIdsByFeed, convertFeedFixedZeroToPercent,
} from "@velocity/db";
import { syncManyPublished } from "@/lib/msc/publishCore";
import { buildFeedFetchHeaders } from "@/lib/feeds/auth";
import { safeFetch } from "@/lib/safeFetch";
import { currentTenantId } from "@/lib/tenant";
import { enqueueFeedRun, feedQueue } from "@/lib/feeds/queue";
import { flatten, serializeNode } from "@/lib/feeds/xml";
import { streamProducts } from "@/lib/feeds/xmlStream";

export async function enqueueRun(feedId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!(await tenantHasModule(tid, "manual_trigger"))) return { ok: false, error: "Paketinizde bu özellik yok." };
  const feed = await getFeed(tid, feedId);
  if (feed?.supplierId) {
    const supplier = await getSupplier(tid, feed.supplierId);
    if (supplier && !supplier.xmlIntegrationActive) return { ok: false, error: "Tedarikçinin XML entegrasyonu kapalı. Tedarikçi ayarlarından açın." };
  }
  // Manuel tetik önceliklidir (zamanlanmış feed'lerin önüne geçer). Feed GERÇEKTEN çalışıyorsa
  // (queued:false) yeni iş eklenmez — kullanıcıya net mesaj döneriz (eskiden "worker çalışmıyor" derdi).
  const { queued } = await enqueueFeedRun({ tenantId: tid, feedId, trigger: "manual" }, { priority: 1 });
  if (!queued) return { ok: false, error: "Bu feed için bir senkron zaten çalışıyor. Bitmesini bekleyip tekrar deneyin." };
  return { ok: true };
}

/** Kuyruktaki işi kaldırır ve çalışan run'a iptal işareti koyar (worker parti aralarında durur). */
export async function cancelRun(feedId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  try { const job = await feedQueue.getJob(`feed-${feedId}`); if (job) await job.remove(); } catch { /* çalışıyor olabilir */ }
  await requestCancelLatestRun(tid, feedId);
  return { ok: true };
}

export interface RunStatus {
  /** Run kimliği — "bu run benim mi?" sorusu SAATLE değil bununla yanıtlanır (istemci/sunucu saatleri farklı olabilir). */
  id: string;
  status: string; processed: number; totalBytes: number; lastRef: string | null; lastName: string | null; lastImage: string | null;
  inserted: number; updated: number; skipped: number; errorMessage: string | null; startedAt: string | null;
  estimatedTotal: number | null; // son başarılı run'ın okuduğu ürün sayısı (yüzde tahmini için)
}

export interface InspectPricing {
  listPrice: number; currency: string; fxRate: number; discounts: number[];
  supplierMargin: number; vatRate: number; extraShipping: number;
}
export interface InspectResult {
  ok: boolean; error?: string;
  matchValue: string; productTag: string; xml: string;
  diagnose: DiagnoseResult; pricing: InspectPricing;
  // Client bileşeni @velocity/db runtime'ını import etmesin diye etiketler sunucudan geçer.
  fieldLabels: Record<string, string>; actionLabels: Record<string, string>;
}

const ACTION_LABELS: Record<string, string> = Object.fromEntries(ACTION_TYPES.map((a) => [a.key, a.label]));

/** Girilen matchValue'ya ait ürünü canlı XML'de bulur; ham blok + değerlendirme izi + fiyat/kâr girdilerini döner. */
export async function inspectProduct(feedId: string, matchValueInput: string): Promise<InspectResult> {
  const empty: InspectResult = { ok: false, matchValue: "", productTag: "", xml: "", diagnose: {} as DiagnoseResult, pricing: { listPrice: 0, currency: "TRY", fxRate: 1, discounts: [], supplierMargin: 0, vatRate: 0, extraShipping: 0 }, fieldLabels: {}, actionLabels: ACTION_LABELS };
  const target = matchValueInput.trim();
  if (!target) return { ...empty, error: "matchValue girin." };
  const tid = await currentTenantId();
  if (!tid) return { ...empty, error: "Oturum yok." };

  const feed = await getFeed(tid, feedId);
  if (!feed) return { ...empty, error: "Feed bulunamadı." };
  if (!feed.xmlUrl) return { ...empty, error: "XML URL tanımlı değil." };
  const productTag = (feed.productNodePath ?? "").split(".").pop() ?? "";
  if (!productTag) return { ...empty, error: "Ürün Bloğu yolu tanımlı değil (Eşleştirme sekmesinden seçin)." };

  const [mappings, rules] = await Promise.all([listMappings(tid, feedId), getRulesWithConditions(tid, feedId)]);

  // Döviz kurları — runEngine ile aynı mantık (manuel / XML attribute / TCMB).
  const rates: Record<string, number> = {};
  let fxAttrs: { usd?: string | null; eur?: string | null; gbp?: string | null } | undefined;
  if (feed.fxSource === "manual") {
    Object.assign(rates, { USD: parseFloat(feed.fxManualUsd ?? "") || 0, EUR: parseFloat(feed.fxManualEur ?? "") || 0, GBP: parseFloat(feed.fxManualGbp ?? "") || 0 });
  } else if (feed.fxSource === "xml") {
    fxAttrs = { usd: feed.fxXmlUsdAttr, eur: feed.fxXmlEurAttr, gbp: feed.fxXmlGbpAttr };
  } else {
    // TCMB (auto): USD + EUR + GBP hepsini tek çekişte al (eskiden yalnız USD → EUR/GBP ürünlerde TL boş).
    try { Object.assign(rates, await getTcmbRates(["USD", "EUR", "GBP"])); } catch { /* kur yoksa dönüşüm boş */ }
  }

  // Canlı XML'i akışla oku; eşleşen ürün düğümünü yakala.
  const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
  const headers = buildFeedFetchHeaders(feed, password);

  // Aramada YALNIZ matchValue gerekir → tek eşleştirme uygulanır. (Eskiden her üründe TAM teşhis
  // -tüm eşleştirmeler + kurallar + iz- kuruluyordu; büyük feed'de dakikalar sürüp sunucu zaman
  // aşımına düşüyordu: "An unexpected response was received from the server".)
  const mvMappings = mappings.filter((m) => m.targetField === "matchValue");
  if (mvMappings.length === 0) return { ...empty, productTag, error: "Eşleştirmelerde \"Eşleştirme Değeri (MatchValue)\" tanımlı değil — önce onu eşleyin." };

  let res: Response;
  try {
    // safeFetch: xmlUrl kullanıcı girdisi → SSRF koruması (runEngine ile aynı davranış).
    res = await safeFetch(feed.xmlUrl, { headers, signal: AbortSignal.timeout(60_000) });
    if (!res.ok || !res.body) return { ...empty, productTag, error: `XML alınamadı (HTTP ${res.status}).` };
  } catch (e) { return { ...empty, productTag, error: "XML alınamadı: " + (e as Error).message }; }

  const norm = (s: string) => s.trim().toLocaleLowerCase("tr-TR");
  const wanted = norm(target);
  let foundObj: Record<string, unknown> | null = null;
  let scanned = 0;
  const MAX_SCAN = 500_000; // güvenlik sınırı
  const startedAt = Date.now();
  const TIME_BUDGET_MS = 45_000; // proxy zaman aşımından ÖNCE nazikçe pes et (asılı kalıp hata sayfası verme)
  let timedOut = false;

  try {
    await streamProducts(
      res.body!, productTag,
      (obj) => {
        if (foundObj) return;
        scanned++;
        const mv = mapProduct(flatten(obj) as never, mvMappings).product.matchValue ?? "";
        if (mv && norm(mv) === wanted) foundObj = obj;
      },
      undefined,
      () => {
        if (!foundObj && Date.now() - startedAt > TIME_BUDGET_MS) timedOut = true;
        return !!foundObj || scanned >= MAX_SCAN || timedOut;
      },
      fxAttrs,
      fxAttrs ? (r) => { Object.assign(rates, r); } : undefined,
    );
  } catch (e) { return { ...empty, productTag, error: "XML ayrıştırılamadı: " + (e as Error).message }; }

  if (!foundObj && timedOut) {
    return { ...empty, productTag, error: `Süre aşıldı — ${scanned.toLocaleString("tr-TR")} ürün tarandı, "${target}" bulunamadı. Değerin XML'deki eşleştirme alanıyla BİREBİR aynı olduğundan emin olun.` };
  }
  if (!foundObj) return { ...empty, productTag, error: `"${target}" matchValue'suna sahip ürün bulunamadı (${scanned.toLocaleString("tr-TR")} ürün tarandı).` };

  // Kesin sonuç: nihai kurlarla yeniden değerlendir + ham bloğu serileştir.
  const diagnose = diagnoseProduct(flatten(foundObj) as never, mappings, rules, { fallbackCurrency: feed.fallbackCurrency, numberFormat: feed.numberFormat, numberFormatByCurrency: feed.numberFormatByCurrency, productFormatOverrides: await getFeedProductFormatOverrides(tid, feedId), pricesIncludeVat: feed.pricesIncludeVat, rates });
  const xml = serializeNode(productTag, foundObj);

  const fp = diagnose.finalProduct;
  const numOf = (v?: string) => parseFloat((v ?? "").replace(",", ".")) || 0;
  const price = numOf(feed.pricesIncludeVat ? fp.priceExVat : fp.price);
  const conv = numOf(fp.priceConverted);
  const currency = (fp.currency || feed.fallbackCurrency || "TRY").toUpperCase();
  const fxRate = currency === "TRY" ? 1 : (price > 0 && conv > 0 ? conv / price : (rates[currency] || 1));
  const supplier = feed.supplierId ? await getSupplier(tid, feed.supplierId) : undefined;
  const pricing: InspectPricing = {
    listPrice: price, currency, fxRate,
    discounts: [fp.discount1, fp.discount2, fp.discount3, fp.discount4, fp.discount5].map(numOf),
    supplierMargin: numOf(supplier?.defaultProfitMargin ?? ""),
    vatRate: numOf(normalizeVatRate(fp.vat) ?? ""),
    extraShipping: numOf(fp.extraShipping),
  };

  const fieldLabels: Record<string, string> = {};
  const addLabel = (k?: string | null) => { if (k && !(k in fieldLabels)) fieldLabels[k] = productFieldLabel(k); };
  diagnose.mapping.forEach((m) => addLabel(m.field));
  addLabel(diagnose.missingField);
  diagnose.rules.forEach((r) => addLabel(r.actionField));

  return { ok: true, matchValue: diagnose.matchValue || target, productTag, xml, diagnose, pricing, fieldLabels, actionLabels: ACTION_LABELS };
}

export async function getRunStatus(feedId: string): Promise<RunStatus | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const [r, estimatedTotal] = await Promise.all([
    getLatestFeedRun(tid, feedId),
    getLastSuccessfulReadCount(tid, feedId),
  ]);
  if (!r) return null;
  return {
    id: r.id,
    status: r.status, processed: r.processedCount, totalBytes: r.totalBytes, lastRef: r.lastRef, lastName: r.lastName, lastImage: r.lastImage,
    inserted: r.insertedCount, updated: r.updatedCount, skipped: r.skippedCount, errorMessage: r.errorMessage,
    startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : null,
    estimatedTotal,
  };
}

export interface FeedOpsSummary {
  pool: { all: number; new: number; removed: number };
  published: number;                    // bu feed'in yayında olan (site+pazaryeri) ürün sayısı
  /** startedAt = XML'in kaynaktan çekildiği an (fetch, run oluşturulduktan hemen sonra başlar). */
  lastRun: { status: string; startedAt: string | null; finishedAt: string | null } | null;
}
/** İşlemler sekmesi durum kartı: havuz/yeni/kaldırılan + yayındaki ürün + son çalışma. */
export async function getFeedOpsSummary(feedId: string): Promise<FeedOpsSummary | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const feed = await getFeed(tid, feedId);
  if (!feed) return null;
  const [pool, pubIds, last] = await Promise.all([
    getFeedProductTabCounts(tid, feedId, feed.newProductDays ?? 0),
    listPublishedMscIdsByFeed(tid, feedId),
    getLatestFeedRun(tid, feedId),
  ]);
  return {
    pool,
    published: pubIds.length,
    lastRun: last ? { status: last.status, startedAt: last.startedAt ? new Date(last.startedAt).toISOString() : null, finishedAt: last.finishedAt ? new Date(last.finishedAt).toISOString() : null } : null,
  };
}

/** Bu feed'in yayındaki tüm ürünlerinin fiyat/stoğunu kanallara yeniden gönderir (elle senkron). */
export async function resyncFeedPublished(feedId: string): Promise<{ ok: boolean; products?: number; updated?: number; failed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const ids = await listPublishedMscIdsByFeed(tid, feedId);
    if (ids.length === 0) return { ok: true, products: 0, updated: 0, failed: 0 };
    const r = await syncManyPublished(tid, ids, "manual");
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Feed'in yayındaki tüm MSC id'leri — elle senkronu parça parça çalıştırıp ilerleme göstermek için. */
export async function getFeedPublishedIds(feedId: string): Promise<{ ok: boolean; ids?: string[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, ids: await listPublishedMscIdsByFeed(tid, feedId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Verilen MSC id kümesini elle (manual → değişmese de) sitelere senkronlar. İlerleme çubuğu bunu batch'ler halinde çağırır. */
export async function resyncFeedPublishedBatch(ids: string[]): Promise<{ ok: boolean; products?: number; updated?: number; failed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!ids.length) return { ok: true, products: 0, updated: 0, failed: 0 };
  try { const r = await syncManyPublished(tid, ids, "manual"); return { ok: true, ...r }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bu feed'in "maliyet fiyatına devralınmış" (Sabit Tutar + değer 0) ürünlerini YÜZDE marja çevirir
 *  ve feed varsayılan marjını uygular. Fiyatı-korunan (dolu değerli) sabit ürünlere dokunmaz. */
export async function convertAdoptedToPercent(feedId: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const count = await convertFeedFixedZeroToPercent(tid, feedId);
    return { ok: true, count };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
