"use server";
import {
  listAiModels, getTenantAiSettings, updateTenantAiSettings, getActiveAiConfigForTenant,
  type AiModelRow, type TenantAiSettingsView, type TenantAiSettingsPatch,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { generateText } from "@/lib/ai/generate";

export interface AiModelOption { id: string; provider: string; modelId: string; label: string }

export async function getAiToolData(): Promise<{ models: AiModelOption[]; settings: TenantAiSettingsView | null }> {
  const t = await currentTenantId();
  if (!t) return { models: [], settings: null };
  const [models, settings] = await Promise.all([listAiModels(), getTenantAiSettings(t)]);
  const opts = (models as AiModelRow[]).filter((m) => m.isActive).map((m) => ({ id: m.id, provider: m.provider, modelId: m.modelId, label: m.label }));
  return { models: opts, settings };
}

export async function saveAiSettings(patch: TenantAiSettingsPatch): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  await updateTenantAiSettings(t, patch);
  return { ok: true };
}

/** Seçili model + kayıtlı anahtarla küçük bir istek atıp bağlantıyı doğrular. */
export async function testAiConnection(): Promise<{ ok: boolean; message: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, message: "Oturum yok." };
  const cfg = await getActiveAiConfigForTenant(t);
  if (!cfg) return { ok: false, message: "Önce bir model seçip ilgili sağlayıcının API anahtarını kaydedin." };
  try {
    const out = await generateText(cfg, "Sen bir bağlantı testisin.", "Yalnızca 'OK' yaz.", 16);
    return { ok: true, message: `Bağlantı başarılı (${cfg.provider} · ${cfg.modelId}). Yanıt: ${out.slice(0, 40) || "(boş)"}` };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
