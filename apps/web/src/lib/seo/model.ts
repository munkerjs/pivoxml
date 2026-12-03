// Toplu SEO için model + güncel tarife anlık görüntüsü (worker-güvenli: göreli import). Panel (seo-editor) ve SEO Otopilot ortak kullanır.
import { resolveAiRoute, getActiveAiConfigForTenant, getTenantAiSettings, getAiModel, type SeoPlanConfig } from "@velocity/db";

/** "Toplu SEO" rotası tanımlıysa ilk adımı (ör. ücretsiz model), yoksa hesabın aktif modeli. */
export async function resolveSeoModel(tenantId: string): Promise<SeoPlanConfig["model"]> {
  const [primary] = await resolveAiRoute(tenantId, "seo");
  if (primary) {
    const builtin = primary.ref?.startsWith("builtin:");
    const inUsd = primary.inputUsd ?? 0, outUsd = primary.outputUsd ?? 0;
    if (builtin && !(inUsd > 0 && outUsd > 0)) throw new Error("Model giriş/çıkış maliyet tarifesi eksik.");
    return {
      provider: primary.provider, model: primary.modelId, ref: primary.ref, label: primary.label,
      inputUsdPerMillion: inUsd, outputUsdPerMillion: outUsd, maxOutputTokens: 4096, capturedAt: new Date().toISOString(),
    };
  }
  const [cfg, settings] = await Promise.all([getActiveAiConfigForTenant(tenantId), getTenantAiSettings(tenantId)]);
  const model = settings.activeAiModelId ? await getAiModel(settings.activeAiModelId) : undefined;
  if (!cfg || !model?.isActive || cfg.provider !== model.provider || cfg.modelId !== model.modelId)
    throw new Error("Entegrasyonlar sayfasında aktif model ve API anahtarı tanımlayın.");
  const rates = [model.inputCostPer1m, model.outputCostPer1m];
  if (rates.some((r) => r == null || String(r).trim() === "" || !Number.isFinite(Number(r)) || Number(r) <= 0))
    throw new Error("Model giriş/çıkış maliyet tarifesi eksik.");
  return {
    provider: cfg.provider, model: cfg.modelId,
    inputUsdPerMillion: Number(rates[0]), outputUsdPerMillion: Number(rates[1]),
    maxOutputTokens: 4096, capturedAt: new Date().toISOString(),
  };
}
