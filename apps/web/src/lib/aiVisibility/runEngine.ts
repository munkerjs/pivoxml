import {
  getVisibilityTarget, listVisibilityPrompts, createVisibilityRun, insertVisibilityResults,
  finishVisibilityRun, getVisibilityKeysForTenant, logAiUsage, type VisibilityResultRow,
} from "@velocity/db";
import { askPerplexity, askGemini } from "./engines";
import { analyzeResponse } from "./analyze";
import { ensureVisibilityPrompts } from "./autoPrompts";

const GEMINI_MODEL = "gemini-2.5-flash";

/** Bir hedef için tam ölçüm: her (aktif prompt × mevcut motor) → çağır → analiz et → kaydet → oranları topla. */
export async function runVisibilityTarget(tenantId: string, targetId: string, trigger: "manual" | "scheduled") {
  const target = await getVisibilityTarget(tenantId, targetId);
  if (!target) return { ok: false, error: "hedef yok" };
  const keys = await getVisibilityKeysForTenant(tenantId);
  const engines: ("perplexity" | "gemini")[] = [];
  if (keys.perplexity) engines.push("perplexity");
  if (keys.gemini) engines.push("gemini");
  // Soru hiç yoksa (kullanıcı eklemeden bıraktıysa) sitenin kategorilerinden otomatik üret — yoksa her hafta
  // "aktif prompt yok" ile boş döner (2026-08 → 11 prod'da 15 ölçüm böyle düştü). Anahtar yoksa boşuna üretme.
  const auto = engines.length ? await ensureVisibilityPrompts(tenantId, target) : { added: 0 as number, error: undefined as string | undefined };
  const all = await listVisibilityPrompts(tenantId, targetId);
  const prompts = all.filter((p) => p.enabled);

  const runId = await createVisibilityRun(tenantId, targetId, trigger, prompts.length);
  if (engines.length === 0 || prompts.length === 0) {
    await finishVisibilityRun(tenantId, runId, { status: "error", errorMessage: engines.length === 0 ? "Perplexity/Gemini anahtarı yok" : all.length > 0 ? "tüm sorular kapalı" : (auto.error ?? "aktif prompt yok") });
    return { ok: false, error: "anahtar veya prompt yok" };
  }

  // Gemini: anahtarları sırayla dene (önce ücretsiz bağlantı). Kota/kredi/yetki hatası alan anahtar bu ölçümde bir daha denenmez.
  const geminiKeys = [...keys.geminiKeys];
  const askGeminiAny = async (text: string) => {
    let last: Error | null = null;
    let waits = 0;
    while (geminiKeys.length) {
      try { return await askGemini(geminiKeys[0].key, GEMINI_MODEL, text); }
      catch (e) {
        last = e as Error;
        // Ücretsiz katman dakikalık sınırı (429): anahtarı bırakma, bekleyip tekrar dene (15/30/60 sn).
        if (geminiKeys[0].free && /\b429\b/.test(last.message) && waits < 3) { await new Promise((r) => setTimeout(r, 15_000 * 2 ** waits)); waits++; continue; }
        waits = 0;
        if (/\b(402|403|429|401)\b|quota|credits|billing|permission/i.test(last.message) && geminiKeys.length > 1) { geminiKeys.shift(); continue; }
        throw last;
      }
    }
    throw last ?? new Error("Gemini anahtarı yok");
  };

  const results: Omit<VisibilityResultRow, "id">[] = [];
  const agg: Record<string, { m: number; c: number; n: number }> = {};
  let okCount = 0; // başarılı (hata atmayan) engine yanıtı sayısı (L22)
  for (const p of prompts) {
    for (const engine of engines) {
      const g = (agg[engine] ??= { m: 0, c: 0, n: 0 });
      g.n++;
      try {
        if (engine === "gemini" && geminiKeys[0]?.free && g.n > 1) await new Promise((r) => setTimeout(r, 6_000)); // ücretsiz katman: ~10 istek/dk
        const res = engine === "perplexity" ? await askPerplexity(keys.perplexity!, p.text) : await askGeminiAny(p.text);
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
    // İlk hatanın kısa metni de yazılır → ekran nedeni (kredi bitti / anahtar reddedildi / kota) gösterebilir.
    const first = results.find((r) => r.excerpt.startsWith("HATA: "))?.excerpt.slice(6).replace(/\s+/g, " ").slice(0, 300) ?? "";
    const errorMessage = `tüm sağlayıcı çağrıları başarısız${first ? ` — ${first}` : ""}`;
    await finishVisibilityRun(tenantId, runId, { status: "error", errorMessage, presenceRate: presence, citationRate: citation, perEngine });
    return { ok: false, error: errorMessage, runId };
  }
  await finishVisibilityRun(tenantId, runId, { status: "success", presenceRate: presence, citationRate: citation, perEngine });
  return { ok: true, runId, presence, citation };
}
