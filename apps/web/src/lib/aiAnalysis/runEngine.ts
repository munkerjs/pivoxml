import {
  getActiveAiConfigForTenant, getOpportunityWeights,
  listPoolProductsForAnalysis, insertAnalysisItems, bumpAnalysisRunProgress, finishAnalysisRun,
  type AnalysisPoolProduct, type OppMarginType,
} from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import type { ProductAnalysisJob } from "./queue";

const BATCH = 60; // token güvenliği için grup boyu (ürün başı ~1 satır metadata)

const SYSTEM = [
  "Sen bir e-ticaret ürün küratörüsün. Sana bir tedarikçi havuzundan ürün listesi verilecek.",
  "Her ürünü Türkiye pazarında SATILABİLİRLİK açısından değerlendir ve bir karar (verdict) + kısa Türkçe neden yaz.",
  "verdict yalnız şu üçünden biri olacak:",
  "- \"sellable\": net satılır (talep görür, marj/veri makul).",
  "- \"uncertain\": olabilir ama riskli/belirsiz (dar kitle, zayıf veri, dalgalı).",
  "- \"not_recommended\": tavsiye etmem (talep düşük, kâr zayıf, eksik/bozuk veri, sorunlu kategori).",
  "reason KISA olsun (en fazla ~12 kelime), somut gerekçe içersin (ör. 'yüksek talep, iyi marj' / 'görselsiz, dar niş').",
  'SADECE şu biçimde geçerli JSON döndür, başka açıklama yazma: { "items": [{ "id": "...", "verdict": "...", "reason": "..." }] }',
].join("\n");

function normVerdict(v: unknown): "sellable" | "uncertain" | "not_recommended" {
  const s = String(v ?? "").toLowerCase().trim();
  if (s === "sellable") return "sellable";
  if (s === "not_recommended" || s === "avoid") return "not_recommended";
  return "uncertain";
}

/** Havuz ürünlerini grup-halinde LLM'e verip verdict+reason alır, results tablosuna yazar, run'ı bitirir. */
export async function runProductAnalysisBatch(job: ProductAnalysisJob): Promise<{ analyzed: number; sellable: number }> {
  const { tenantId, runId } = job;
  try {
    const cfg = await getActiveAiConfigForTenant(tenantId).catch(() => null);
    if (!cfg) { await finishAnalysisRun(tenantId, runId, { status: "error", errorMessage: "AI modeli/anahtarı tanımlı değil — Araçlar → Entegrasyonlar." }); return { analyzed: 0, sellable: 0 }; }
    const weights = await getOpportunityWeights(tenantId);
    const products = await listPoolProductsForAnalysis(tenantId, {
      weights, marginType: job.marginType as OppMarginType, marginValue: job.marginValue, category: job.category, limit: job.limit,
    });
    if (!products.length) { await finishAnalysisRun(tenantId, runId, { status: "success" }); return { analyzed: 0, sellable: 0 }; }

    let totalSellable = 0;
    for (let i = 0; i < products.length; i += BATCH) {
      const chunk = products.slice(i, i + BATCH);
      const verdicts = await analyzeChunk(cfg, chunk);
      let s = 0, u = 0, a = 0;
      const items = chunk.map((p) => {
        const vr = verdicts.get(p.id) ?? { verdict: "uncertain" as const, reason: "" };
        if (vr.verdict === "sellable") s++; else if (vr.verdict === "not_recommended") a++; else u++;
        return {
          feedProductId: p.id, name: p.name ?? "", brand: p.brand, category: p.category,
          priceConverted: p.priceConverted, stock: p.stock, image: p.image, score: p.score,
          verdict: vr.verdict, reason: vr.reason.slice(0, 240),
        };
      });
      await insertAnalysisItems(tenantId, runId, items);
      await bumpAnalysisRunProgress(tenantId, runId, { done: chunk.length, sellable: s, uncertain: u, avoid: a });
      totalSellable += s;
    }
    await finishAnalysisRun(tenantId, runId, { status: "success" });
    return { analyzed: products.length, sellable: totalSellable };
  } catch (e) {
    await finishAnalysisRun(tenantId, runId, { status: "error", errorMessage: (e as Error).message.slice(0, 400) }).catch(() => {});
    throw e;
  }
}

/** Tek grup için LLM çağrısı → id → {verdict, reason}. Hata/eksik id'de sessizce 'uncertain' düşer. */
async function analyzeChunk(cfg: Parameters<typeof generateText>[0], chunk: AnalysisPoolProduct[]): Promise<Map<string, { verdict: "sellable" | "uncertain" | "not_recommended"; reason: string }>> {
  const out = new Map<string, { verdict: "sellable" | "uncertain" | "not_recommended"; reason: string }>();
  const valid = new Set(chunk.map((p) => p.id));
  const list = chunk.map((p) => [p.id, p.name ?? "", p.brand ?? "", p.category ?? "", p.priceConverted ?? "", p.stock ?? "", (p.image ? "görselli" : "görselsiz")].join("\t")).join("\n");
  const user = [
    "Ürünler (id, ad, marka, kategori, fiyat₺, stok, görsel):",
    list,
    "",
    'Her ürün için değerlendirme döndür. JSON biçimi: { "items": [{ "id": "...", "verdict": "sellable|uncertain|not_recommended", "reason": "..." }] }',
  ].join("\n");
  try {
    const raw = await generateText(cfg, SYSTEM, user, 4000, { json: true, feature: "product-analysis" });
    // DİKKAT: extractJson yalnız-NESNE ayrıştırır (top-level dizi bozulur) → sonuçları { items: [...] } NESNESİNE sar.
    const parsed = extractJson<{ items?: { id: string; verdict: string; reason: string }[] }>(raw);
    const arr = Array.isArray(parsed?.items) ? parsed.items! : [];
    for (const r of arr) {
      if (r && typeof r.id === "string" && valid.has(r.id)) out.set(r.id, { verdict: normVerdict(r.verdict), reason: String(r.reason ?? "") });
    }
  } catch { /* çağrı/ayrıştırma hatası → grup 'uncertain' olarak düşer (aşağıda) */ }
  return out;
}
