import {
  getVisibilityTarget, listVisibilityPrompts, createVisibilityRun, insertVisibilityResults,
  finishVisibilityRun, getVisibilityKeysForTenant, logAiUsage, type VisibilityResultRow,
} from "@velocity/db";
import { askPerplexity, askGemini } from "./engines";
import { analyzeResponse } from "./analyze";

const GEMINI_MODEL = "gemini-2.5-flash";

/** Bir hedef için tam ölçüm: her (aktif prompt × mevcut motor) → çağır → analiz et → kaydet → oranları topla. */
export async function runVisibilityTarget(tenantId: string, targetId: string, trigger: "manual" | "scheduled") {
  const target = await getVisibilityTarget(tenantId, targetId);
  if (!target) return { ok: false, error: "hedef yok" };
  const prompts = (await listVisibilityPrompts(tenantId, targetId)).filter((p) => p.enabled);
  const keys = await getVisibilityKeysForTenant(tenantId);
  const engines: ("perplexity" | "gemini")[] = [];
  if (keys.perplexity) engines.push("perplexity");
  if (keys.gemini) engines.push("gemini");

  const runId = await createVisibilityRun(tenantId, targetId, trigger, prompts.length);
  if (engines.length === 0 || prompts.length === 0) {
    await finishVisibilityRun(tenantId, runId, { status: "error", errorMessage: engines.length === 0 ? "Perplexity/Gemini anahtarı yok" : "aktif prompt yok" });
    return { ok: false, error: "anahtar veya prompt yok" };
  }

  const results: Omit<VisibilityResultRow, "id">[] = [];
  const agg: Record<string, { m: number; c: number; n: number }> = {};
  let okCount = 0; // başarılı (hata atmayan) engine yanıtı sayısı (L22)
  for (const p of prompts) {
    for (const engine of engines) {
      const g = (agg[engine] ??= { m: 0, c: 0, n: 0 });
      g.n++;
      try {
        const res = engine === "perplexity" ? await askPerplexity(keys.perplexity!, p.text) : await askGemini(keys.gemini!, GEMINI_MODEL, p.text);
        if (res.usage) void logAiUsage({ tenantId, feature: "ai_visibility", provider: engine, modelId: engine === "perplexity" ? "sonar" : GEMINI_MODEL, inputTokens: res.usage.input, outputTokens: res.usage.output }).catch(() => {});
        const a = analyzeResponse(res, target.brandAliases, target.domain);
        if (a.mentioned) g.m++;
        if (a.cited) g.c++;
        okCount++;
        results.push({ promptId: p.id, engine, mentioned: a.mentioned, cited: a.cited, citations: a.matchedCitations.length ? a.matchedCitations : res.citations, excerpt: res.text.slice(0, 500) });
      } catch (e) {
        results.push({ promptId: p.id, engine, mentioned: false, cited: false, citations: [], excerpt: "HATA: " + (e as Error).message });
      }
    }
  }

  await insertVisibilityResults(tenantId, runId, results);
  const totN = results.length || 1;
  const presence = (results.filter((r) => r.mentioned).length / totN) * 100;
  const citation = (results.filter((r) => r.cited).length / totN) * 100;
  const perEngine: Record<string, { presence: number; citation: number }> = {};
  for (const [e, g] of Object.entries(agg)) perEngine[e] = { presence: g.n ? (g.m / g.n) * 100 : 0, citation: g.n ? (g.c / g.n) * 100 : 0 };
  if (okCount === 0) {
    // Tüm sağlayıcı çağrıları hata aldıysa koşuyu 'success + %0' saymak yanıltıcı — 'error' işaretle (L22).
    await finishVisibilityRun(tenantId, runId, { status: "error", errorMessage: "tüm sağlayıcı çağrıları başarısız", presenceRate: presence, citationRate: citation, perEngine });
    return { ok: false, error: "tüm sağlayıcı çağrıları başarısız", runId };
  }
  await finishVisibilityRun(tenantId, runId, { status: "success", presenceRate: presence, citationRate: citation, perEngine });
  return { ok: true, runId, presence, citation };
}
