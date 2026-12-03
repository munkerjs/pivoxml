// Önbellekli Google arama sonucu (worker-güvenli). Önbellek 14 gün; gerçek çekim öncesi aylık hak atomik ayrılır.
import { getSerpConfig, getCachedSerp, saveSerpResult, reserveSerpCredit, releaseSerpCredit, setSerpError } from "@velocity/db";
import { serpQueryKey, type SerpSnapshot } from "./core";
import { fetchSerper, SerperError } from "./serper";

export const SERP_CACHE_DAYS = 14;

export type SerpResult =
  | { ok: true; snapshot: SerpSnapshot; cached: boolean; fetchedAt: string }
  | { ok: false; reason: "no_key" | "limit" | "error"; message: string };

export async function getSerp(tenantId: string, query: string, opts: { force?: boolean; gl?: string; hl?: string } = {}): Promise<SerpResult> {
  const q = query.replace(/\s+/g, " ").trim().slice(0, 200);
  if (q.length < 2) return { ok: false, reason: "error", message: "Arama kelimesi çok kısa." };
  const cfg = await getSerpConfig(tenantId);
  if (!cfg) return { ok: false, reason: "no_key", message: "serper.dev API anahtarı tanımlı değil (Entegrasyonlar)." };
  const gl = opts.gl ?? cfg.gl, hl = opts.hl ?? cfg.hl, key = serpQueryKey(q);
  if (!opts.force) {
    const hit = await getCachedSerp(tenantId, key, gl, hl, SERP_CACHE_DAYS);
    if (hit) return { ok: true, snapshot: hit.data as SerpSnapshot, cached: true, fetchedAt: hit.fetchedAt };
  }
  if (!(await reserveSerpCredit(tenantId)))
    return { ok: false, reason: "limit", message: "Bu ayki Google arama sınırına ulaşıldı (Entegrasyonlar > Google Arama Sonuçları)." };
  try {
    const snapshot = await fetchSerper(cfg.apiKey, q, gl, hl);
    await saveSerpResult(tenantId, { queryKey: key, gl, hl, query: q, data: snapshot });
    await setSerpError(tenantId, null);
    return { ok: true, snapshot, cached: false, fetchedAt: new Date().toISOString() };
  } catch (e) {
    if (!(e instanceof SerperError && e.billed)) await releaseSerpCredit(tenantId);
    const message = (e as Error).message;
    await setSerpError(tenantId, message);
    return { ok: false, reason: "error", message };
  }
}
