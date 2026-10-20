// Pivo Asistan model seçimi (sunucu): yerleşik model (ai_models uuid) · "auto" (asistan yönlendirmesi: ücretsizler önce,
// en sonda hesabın aktif ücretli modeli) · "conn:<bağlantı>:<model>" (Ücretsiz Modeller'deki tek bir bağlantı modeli,
// arkasından aynı yedek zinciri). Asistan bütçeli/strict çalışır; yedeğe geçişi engine.ts yapar.
import {
  resolveAiRoute, getActiveAiConfigForTenant, listAiModels, listAiConnections, getAiConnectionSecret,
  type ActiveAiConfig,
} from "@velocity/db";
import type { AssistantModelOption } from "./model-options";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_RE = new RegExp(`^${UUID}$`, "i");
const CONN_RE = new RegExp(`^conn:(${UUID}):(.{1,200})$`, "i");
export const AUTO_MODEL = "auto";

export function isAssistantModelRef(v: string): boolean {
  return v === AUTO_MODEL || UUID_RE.test(v) || CONN_RE.test(v);
}

type Rates = { input: number; output: number } | null;
export interface AssistantChain { cfg: ActiveAiConfig; rates: Rates; label: string; fallbacks: { cfg: ActiveAiConfig; rates: Rates }[] }

const keyOf = (c: ActiveAiConfig) => `${c.provider}|${c.baseUrl ?? ""}|${c.modelId}`;
const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Seçimi çalıştırılabilir zincire çevirir; hiç model yoksa null. */
export async function resolveAssistantChain(tenantId: string, modelRef?: string): Promise<AssistantChain | null> {
  const catalog = await listAiModels();
  const ratesOf = (c: ActiveAiConfig): Rates => {
    if (ok(c.inputUsd) && ok(c.outputUsd)) return { input: c.inputUsd!, output: c.outputUsd! };
    const m = catalog.find((x) => x.provider === c.provider && x.modelId === c.modelId);
    const r = m ? { input: Number(m.inputCostPer1m), output: Number(m.outputCostPer1m) } : null;
    return r && ok(r.input) && ok(r.output) ? r : null;
  };
  const labelOf = (c: ActiveAiConfig) => c.label ?? catalog.find((x) => x.provider === c.provider && x.modelId === c.modelId)?.label ?? c.modelId;

  // Yerleşik model (eski davranış: tek model, yedeksiz).
  if (!modelRef || UUID_RE.test(modelRef)) {
    const cfg = await getActiveAiConfigForTenant(tenantId, modelRef);
    return cfg ? { cfg, rates: ratesOf(cfg), label: labelOf(cfg), fallbacks: [] } : null;
  }

  const [route, paid] = await Promise.all([
    resolveAiRoute(tenantId, "assistant").catch(() => [] as ActiveAiConfig[]),
    getActiveAiConfigForTenant(tenantId).catch(() => null),
  ]);
  let head: ActiveAiConfig | null = null;
  const m = CONN_RE.exec(modelRef);
  if (m) {
    const [, connId, model] = m;
    head = route.find((c) => c.ref === connId && c.modelId === model) ?? null;
    if (!head) {
      // Yönlendirmede olmayan bağlantı modeli de seçilebilir.
      const [secret, conns] = await Promise.all([getAiConnectionSecret(tenantId, connId), listAiConnections(tenantId)]);
      const conn = conns.find((c) => c.id === connId && c.enabled);
      const mm = conn?.models.find((x) => x.id === model);
      if (!secret?.apiKey || !conn || !mm) return null;
      head = { provider: "openai_compat", modelId: model, apiKey: secret.apiKey, baseUrl: secret.baseUrl, vendor: conn.preset, tenantId, ref: connId,
        label: `${conn.label} · ${mm.label ?? model}`, inputUsd: mm.inputUsd ?? 0, outputUsd: mm.outputUsd ?? 0 };
    }
  }
  const seen = new Set<string>();
  const chain = [head, ...route, paid].filter((c): c is ActiveAiConfig => !!c).filter((c) => {
    const k = keyOf(c);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 6);
  if (!chain.length) return null;
  const [first, ...rest] = chain;
  return {
    cfg: first, rates: ratesOf(first),
    label: m ? labelOf(first) : `Otomatik · ${labelOf(first)}`,
    fallbacks: rest.map((cfg) => ({ cfg, rates: ratesOf(cfg) })),
  };
}

/** Model seçicide yerleşiklerin önüne eklenecek seçenekler: Otomatik + açık bağlantıların modelleri (ücretsizler önce). */
export async function assistantRouteOptions(tenantId: string): Promise<{ options: AssistantModelOption[]; hasFree: boolean }> {
  const conns = (await listAiConnections(tenantId).catch(() => [])).filter((c) => c.enabled && c.keySet);
  const items = conns.flatMap((c) => c.models.map((mm) => ({
    id: `conn:${c.id}:${mm.id}`, provider: "openai_compat", modelId: mm.id,
    free: !(mm.inputUsd || mm.outputUsd), label: `${c.label} · ${mm.label ?? mm.id}`,
  }))).sort((a, b) => Number(b.free) - Number(a.free));
  if (!items.length) return { options: [], hasFree: false };
  const hasFree = items.some((i) => i.free);
  return {
    hasFree,
    options: [
      { id: AUTO_MODEL, provider: "auto", modelId: AUTO_MODEL, label: hasFree ? "Otomatik — ücretsiz modeller önce" : "Otomatik — yönlendirme sırası" },
      ...items.map((i) => ({ id: i.id, provider: i.provider, modelId: i.modelId, label: `${i.label}${i.free ? " (ücretsiz)" : ""}` })),
    ],
  };
}
