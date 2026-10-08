// Desi Analizi koşucusu (worker). Yayındaki ürünleri sayfa sayfa gezer: gerekiyorsa AI ile ölçü tahmin eder,
// seçili site + kargo tarifesine göre kâr satırlarını hesaplar. Karta YAZMAZ. Göreli import (worker-safe).
import {
  getDesiSettings, getChannel, listShippingCarriers, listDesiCandidatesPage, countDesiCandidates, listMscsByIdsOrSkus,
  getDesiEstimates, upsertDesiEstimates, upsertDesiRows, pruneDesiRows, getActiveAiConfigForTenant,
  type DesiAnalysisSettings, type DesiEstimateRow, type MscRow, type ActiveAiConfig,
} from "@velocity/db";
import { mscPricingOf } from "../msc/publishCore";
import { analyzeRow, type DesiSettings, type Tariff } from "./calc";
import { aiEstimateBatch, basisHash, DEFAULT_BULKY_KEYWORDS, needsAi, type EstimateInput } from "./estimate";
import { writeDesiProgress, type DesiProgress } from "./queue";

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
export interface DesiContext { channelId: string; pricesTaxInclusive: boolean; tariff: Tariff; settings: DesiSettings; keywords: string[] }

/** Ayarları çözer (varsayılanlar dahil); site/kargo seçilmemişse ya da bulunamazsa hata metni döner. */
export async function resolveDesiContext(tid: string, s?: DesiAnalysisSettings): Promise<DesiContext | { error: string }> {
  s ??= await getDesiSettings(tid);
  if (!s.channelId) return { error: "Önce analiz edilecek siteyi seçin." };
  if (!s.carrierId) return { error: "Önce kargo firmasını seçin." };
  const ch = await getChannel(tid, s.channelId);
  if (!ch || ch.type !== "woocommerce") return { error: "Seçili site bulunamadı (yalnız WooCommerce siteleri)." };
  const carrier = (await listShippingCarriers(tid)).find((c) => c.id === s!.carrierId);
  if (!carrier) return { error: "Seçili kargo firması bulunamadı." };
  if (!carrier.tiers.length) return { error: `${carrier.name} için desi tarifesi tanımlı değil (Araçlar > Kargolar).` };
  const siteThreshold = Number(ch.settings?.freeShipping?.threshold ?? 0);
  return {
    channelId: ch.id, pricesTaxInclusive: ch.pricesTaxInclusive,
    tariff: { tiers: carrier.tiers, extras: carrier.extras },
    settings: { threshold: s.threshold ?? (siteThreshold > 0 ? siteThreshold : 2000), customerFee: s.customerFee ?? 115, lowProfit: s.lowProfit ?? 50 },
    keywords: s.bulkyKeywords?.length ? s.bulkyKeywords : DEFAULT_BULKY_KEYWORDS,
  };
}

const toInput = (m: MscRow): EstimateInput => ({ mscId: m.id, name: m.name ?? "", category: m.category ?? null, brand: m.brand ?? null, weight: num(m.weight), en: num(m.en), boy: num(m.boy), yukseklik: num(m.yukseklik) });

/** Verilen kartlar için kâr satırlarını hesaplar + yazar (AI yok). Elle ölçü düzeltmesinden sonra da kullanılır. */
export async function computeDesiRows(tid: string, ctx: DesiContext, items: { msc: MscRow; lastSyncedPrice: string | null }[], estimates?: Map<string, DesiEstimateRow>): Promise<void> {
  estimates ??= await getDesiEstimates(tid, items.map((i) => i.msc.id));
  const rows = items.map(({ msc, lastSyncedPrice }) => {
    const est = estimates!.get(msc.id) ?? null;
    const r = analyzeRow({
      card: { en: num(msc.en), boy: num(msc.boy), yukseklik: num(msc.yukseklik), weight: num(msc.weight) },
      estimate: est ? { en: est.en, boy: est.boy, yukseklik: est.yukseklik, weight: est.weight, source: est.source } : null,
      lastSyncedPrice: num(lastSyncedPrice), pricesTaxInclusive: ctx.pricesTaxInclusive, vatRate: num(msc.vatRate) ?? 0,
      netCost: mscPricingOf(msc).netCostTRY,
    }, ctx.tariff, ctx.settings);
    return { mscId: msc.id, ...r.dims, desi: r.desi, desiSource: r.desiSource, shippingCost: r.shippingCost, shippingToUs: r.shippingToUs,
      salePrice: r.salePrice, saleExVat: r.saleExVat, netCost: r.netCost, netProfit: r.netProfit, status: r.status };
  });
  await upsertDesiRows(tid, ctx.channelId, rows);
}

const PAGE = 200, AI_BATCH = 40;
export async function runDesiAnalysis(tid: string, useAi: boolean): Promise<void> {
  const startedAt = Date.now();
  const prog: DesiProgress = { state: "running", total: 0, processed: 0, aiItems: 0, aiCalls: 0, aiFailed: 0, note: null, current: null, startedAt, finishedAt: null };
  const save = () => writeDesiProgress(tid, prog);
  try {
    const ctx = await resolveDesiContext(tid);
    if ("error" in ctx) { Object.assign(prog, { state: "error", note: ctx.error, finishedAt: Date.now() }); await save(); return; }
    prog.total = await countDesiCandidates(tid, ctx.channelId);
    await save();
    let cfg: ActiveAiConfig | null = useAi ? await getActiveAiConfigForTenant(tid) : null;
    if (useAi && !cfg) prog.note = "AI ayarı yok — ölçüler yalnız kart verisi ve ağırlıkla hesaplandı.";
    let consecutiveFail = 0, after: string | null = null;
    for (;;) {
      const page = await listDesiCandidatesPage(tid, ctx.channelId, after, PAGE);
      if (!page.length) break;
      after = page[page.length - 1].mscId;
      const mscs = await listMscsByIdsOrSkus(tid, page.map((p) => p.mscId), []);
      const byId = new Map(mscs.map((m) => [m.id, m]));
      const estimates = await getDesiEstimates(tid, mscs.map((m) => m.id));
      if (cfg) {
        const need = mscs.map(toInput).filter((p) => needsAi(p, estimates.get(p.mscId) ?? null, ctx.keywords));
        for (let i = 0; i < need.length && cfg; i += AI_BATCH) {
          const batch = need.slice(i, i + AI_BATCH);
          prog.current = batch[0]?.name ?? null;
          try {
            const dims = await aiEstimateBatch(cfg, batch);
            prog.aiCalls++; consecutiveFail = 0;
            const rows: DesiEstimateRow[] = [];
            for (const p of batch) {
              const d = dims.get(p.mscId);
              if (!d) { prog.aiFailed++; continue; }
              rows.push({ mscId: p.mscId, en: d.en, boy: d.boy, yukseklik: d.yukseklik, weight: d.weight, source: "ai", confidence: d.confidence, basisHash: basisHash(p) });
            }
            await upsertDesiEstimates(tid, rows);
            for (const r of rows) if (estimates.get(r.mscId)?.source !== "manual") estimates.set(r.mscId, r);
            prog.aiItems += rows.length;
          } catch (e) {
            prog.aiFailed += batch.length;
            const msg = (e as Error).message || "";
            // Kota dolduysa ya da üst üste hata varsa AI'ı bu koşuda bırak; kalanlar ağırlıkla hesaplanır.
            if (/kota|limit|quota/i.test(msg) || ++consecutiveFail >= 3) {
              cfg = null;
              prog.note = /kota|limit|quota/i.test(msg) ? "Aylık AI kotası doldu — kalan ürünler ağırlıkla hesaplandı." : "AI üst üste hata verdi — kalan ürünler ağırlıkla hesaplandı.";
            }
          }
          await save();
        }
      }
      await computeDesiRows(tid, ctx, page.filter((p) => byId.has(p.mscId)).map((p) => ({ msc: byId.get(p.mscId)!, lastSyncedPrice: p.lastSyncedPrice })), estimates);
      prog.processed += page.length;
      prog.current = null;
      await save();
    }
    await pruneDesiRows(tid, ctx.channelId, new Date(startedAt));
    Object.assign(prog, { state: "done", finishedAt: Date.now(), current: null });
    await save();
  } catch (e) {
    Object.assign(prog, { state: "error", note: (e as Error).message?.slice(0, 200) || "Analiz tamamlanamadı.", finishedAt: Date.now() });
    await save();
  }
}
