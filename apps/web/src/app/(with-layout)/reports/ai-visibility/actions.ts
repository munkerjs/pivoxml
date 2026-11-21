"use server";
import {
  listVisibilityTargets, getVisibilityTarget, createVisibilityTarget, countVisibilityTargets, updateVisibilityTarget, deleteVisibilityTarget,
  listVisibilityPrompts, addVisibilityPrompts, updateVisibilityPrompt, deleteVisibilityPrompt,
  listVisibilityRuns, getLatestRunResults, visibilityTrend,
  listChannelsPage, getActiveAiConfigForTenant, getVisibilityKeysForTenant,
  type VisibilityTargetRow, type VisibilityPromptRow, type VisibilityRunRow, type VisibilityResultRow, type VisibilityTrendPoint,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { enqueueVisibility } from "@/lib/aiVisibility/queue";
import { generateVisibilityPrompts } from "@/lib/aiVisibility/prompts";
import { ensureVisibilityPrompts } from "@/lib/aiVisibility/autoPrompts";

type R<T = object> = { ok: boolean; error?: string } & Partial<T>;
const host = (url: string): string => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; } };

export async function listTargets(): Promise<VisibilityTargetRow[]> {
  const tid = await currentTenantId();
  return tid ? listVisibilityTargets(tid) : [];
}

export interface TargetDetailData {
  target: VisibilityTargetRow;
  prompts: VisibilityPromptRow[];
  runs: VisibilityRunRow[];
  latest: { run: VisibilityRunRow | null; results: VisibilityResultRow[] };
  trend: VisibilityTrendPoint[];
}
export async function getTargetDetail(targetId: string): Promise<TargetDetailData | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const target = await getVisibilityTarget(tid, targetId);
  if (!target) return null;
  const [prompts, runs, latest, trend] = await Promise.all([
    listVisibilityPrompts(tid, targetId), listVisibilityRuns(tid, targetId, 20),
    getLatestRunResults(tid, targetId), visibilityTrend(tid, targetId, 12),
  ]);
  return { target, prompts, runs, latest, trend };
}

/** Henüz hedefi olmayan siteler (yeni hedef için). */
export async function listChannelsForNew(): Promise<{ id: string; name: string; storeUrl: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const [page, targets] = await Promise.all([listChannelsPage(tid, { pageIndex: 0, pageSize: 200 }), listVisibilityTargets(tid)]);
  const used = new Set(targets.map((t) => t.channelId));
  return page.rows.filter((c) => !used.has(c.id) && !!c.storeUrl).map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl }));
}

export async function createTarget(channelId: string, brandAliases: string[]): Promise<R<{ id: string }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const page = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200 });
  const ch = page.rows.find((c) => c.id === channelId);
  if (!ch) return { ok: false, error: "Site bulunamadı." };
  const domain = host(ch.storeUrl);
  if (!domain) return { ok: false, error: "Sitenin geçerli bir adresi yok." };
  const aliases = brandAliases.map((a) => a.trim()).filter(Boolean);
  if (aliases.length === 0) return { ok: false, error: "En az bir marka adı girin." };
  const lim = await limitBlock(tid, "maxAiVisibilityTargets", () => countVisibilityTargets(tid), "AI Görünürlük sitesi");
  if (lim) return { ok: false, error: lim };
  let id: string;
  try { id = await createVisibilityTarget(tid, { channelId, domain, brandAliases: aliases }); }
  catch (e) { return { ok: false, error: (e as Error).message }; }
  // Boş kalmasın: sitenin ürün kategorilerinden 10 soru hazırla + ilk ölçümü başlat (anahtar varsa).
  try {
    const target = await getVisibilityTarget(tid, id);
    const keys = await getVisibilityKeysForTenant(tid);
    if (target && (keys.gemini || keys.perplexity)) {
      await ensureVisibilityPrompts(tid, target);
      await enqueueVisibility({ tenantId: tid, targetId: id, trigger: "manual" });
    }
  } catch { /* soru/ölçüm sonradan sayfadan yapılabilir */ }
  return { ok: true, id };
}

export async function updateTarget(id: string, patch: { brandAliases?: string[]; enabled?: boolean; weekly?: boolean }): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await updateVisibilityTarget(tid, id, patch); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteTarget(id: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteVisibilityTarget(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function suggestPrompts(targetId: string, category: string): Promise<R<{ prompts: string[] }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const [target, cfg] = await Promise.all([getVisibilityTarget(tid, targetId), getActiveAiConfigForTenant(tid)]);
  if (!target) return { ok: false, error: "Hedef bulunamadı." };
  if (!cfg) return { ok: false, error: "AI modeli/anahtarı tanımlı değil (Araçlar → Entegrasyonlar)." };
  try { const prompts = await generateVisibilityPrompts(cfg, target.brandAliases[0] ?? target.domain, category, 10); return { ok: true, prompts }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function addPrompts(targetId: string, texts: string[]): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await addVisibilityPrompts(tid, targetId, texts); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function editPrompt(id: string, patch: { text?: string; enabled?: boolean }): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await updateVisibilityPrompt(tid, id, patch); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removePrompt(id: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteVisibilityPrompt(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function runNow(targetId: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await enqueueVisibility({ tenantId: tid, targetId, trigger: "manual" }); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kurulum durumu: ölçüm için Gemini/Perplexity anahtarı var mı (değerler istemciye GİTMEZ). */
export async function getVisibilitySetup(): Promise<{ hasEngineKey: boolean; engines: string[] }> {
  const tid = await currentTenantId();
  if (!tid) return { hasEngineKey: false, engines: [] };
  const k = await getVisibilityKeysForTenant(tid);
  const engines = [k.gemini ? "Gemini" : "", k.perplexity ? "Perplexity" : ""].filter(Boolean);
  return { hasEngineKey: engines.length > 0, engines };
}

/** Soru listesi boşsa sitenin kategorilerinden 10 soru üret (sayfadaki düğme). */
export async function autoPromptsNow(targetId: string): Promise<R<{ added: number }>> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const target = await getVisibilityTarget(tid, targetId);
  if (!target) return { ok: false, error: "Hedef bulunamadı." };
  const r = await ensureVisibilityPrompts(tid, target);
  return r.error ? { ok: false, error: r.error } : { ok: true, added: r.added };
}
