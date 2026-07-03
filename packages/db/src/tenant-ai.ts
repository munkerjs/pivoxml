import { eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";
import type { ActiveAiConfig } from "./settings";
import type { AiProviderKind } from "./ai";

export interface TenantAiSettingsView {
  activeAiModelId: string | null;
  anthropicKeySet: boolean;
  openaiKeySet: boolean;
  geminiKeySet: boolean;
}

export interface TenantAiSettingsPatch {
  activeAiModelId?: string | null;
  anthropicApiKey?: string; // boş/undefined → mevcut korunur
  openaiApiKey?: string;
  geminiApiKey?: string;
}

async function ensureRow(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const found = await tx.query.tenantAiSettings.findFirst({ where: eq(schema.tenantAiSettings.tenantId, tenantId) });
    if (found) return found;
    const [created] = await tx.insert(schema.tenantAiSettings).values({ tenantId }).returning();
    return created;
  });
}

export async function getTenantAiSettings(tenantId: string): Promise<TenantAiSettingsView> {
  const r = await ensureRow(tenantId);
  return {
    activeAiModelId: r.activeAiModelId,
    anthropicKeySet: !!r.anthropicKeyEnc,
    openaiKeySet: !!r.openaiKeyEnc,
    geminiKeySet: !!r.geminiKeyEnc,
  };
}

export async function updateTenantAiSettings(tenantId: string, patch: TenantAiSettingsPatch): Promise<void> {
  await ensureRow(tenantId);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.activeAiModelId !== undefined) set.activeAiModelId = patch.activeAiModelId || null;
  if (patch.anthropicApiKey) set.anthropicKeyEnc = encryptSecret(patch.anthropicApiKey);
  if (patch.openaiApiKey) set.openaiKeyEnc = encryptSecret(patch.openaiApiKey);
  if (patch.geminiApiKey) set.geminiKeyEnc = encryptSecret(patch.geminiApiKey);
  await withTenant(tenantId, (tx) => tx.update(schema.tenantAiSettings).set(set).where(eq(schema.tenantAiSettings.tenantId, tenantId)));
}

/** Tenant'ın seçtiği model (global katalog) + kendi çözülmüş API anahtarı. Eksikse null. */
export async function getActiveAiConfigForTenant(tenantId: string): Promise<ActiveAiConfig | null> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.query.tenantAiSettings.findFirst({ where: eq(schema.tenantAiSettings.tenantId, tenantId) });
    if (!r || !r.activeAiModelId) return null;
    // aiModels global katalog (RLS'siz) — aynı tx ile okunabilir.
    const m = await tx.query.aiModels.findFirst({ where: eq(schema.aiModels.id, r.activeAiModelId) });
    if (!m || !m.isActive) return null;
    const provider = m.provider as AiProviderKind;
    const enc = provider === "openai" ? r.openaiKeyEnc : provider === "gemini" ? r.geminiKeyEnc : r.anthropicKeyEnc;
    if (!enc) return null;
    return { provider, modelId: m.modelId, apiKey: decryptSecret(enc) };
  });
}
