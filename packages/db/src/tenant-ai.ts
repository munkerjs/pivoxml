import { eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";
import type { ActiveAiConfig } from "./settings";
import type { AiProviderKind } from "./ai";
import { resolveAiRoute, AI_GROUPS } from "./tenant-ai-connections";

export interface TenantAiSettingsView {
  activeAiModelId: string | null;
  anthropicKeySet: boolean;
  openaiKeySet: boolean;
  geminiKeySet: boolean;
  pexelsKeySet: boolean;
  unsplashKeySet: boolean;
  perplexityKeySet: boolean;
  falKeySet: boolean;
  ideogramKeySet: boolean;
  elevenlabsKeySet: boolean;
  pixabayKeySet: boolean;
  indexNowKey: string | null; // gizli değil → istemciye döner
}

export interface TenantAiSettingsPatch {
  activeAiModelId?: string | null;
  anthropicApiKey?: string; // boş/undefined → mevcut korunur
  openaiApiKey?: string;
  geminiApiKey?: string;
  pexelsApiKey?: string;
  unsplashApiKey?: string;
  perplexityApiKey?: string;
  falApiKey?: string;
  ideogramApiKey?: string;
  elevenlabsApiKey?: string;
  pixabayApiKey?: string;
  indexNowKey?: string; // "" → temizle
}

async function ensureRow(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    // Not: relational query API (tx.query.*) global db cache'i yüzünden yeni tabloyu tanımayabilir → select() kullan.
    const [found] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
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
    pexelsKeySet: !!r.pexelsKeyEnc,
    unsplashKeySet: !!r.unsplashKeyEnc,
    perplexityKeySet: !!r.perplexityKeyEnc,
    falKeySet: !!r.falKeyEnc,
    ideogramKeySet: !!r.ideogramKeyEnc,
    elevenlabsKeySet: !!r.elevenlabsKeyEnc,
    pixabayKeySet: !!r.pixabayKeyEnc,
    indexNowKey: r.indexnowKey ?? null,
  };
}
/** IndexNow anahtarı (yoksa üretip kaydeder). Gizli değil. */
export async function getOrCreateIndexNowKey(tenantId: string): Promise<string> {
  const r = await ensureRow(tenantId);
  if (r.indexnowKey) return r.indexnowKey;
  const key = Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  await withTenant(tenantId, (tx) => tx.update(schema.tenantAiSettings).set({ indexnowKey: key, updatedAt: new Date() }).where(eq(schema.tenantAiSettings.tenantId, tenantId)));
  return key;
}

export async function updateTenantAiSettings(tenantId: string, patch: TenantAiSettingsPatch): Promise<void> {
  await ensureRow(tenantId);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.activeAiModelId !== undefined) set.activeAiModelId = patch.activeAiModelId || null;
  if (patch.anthropicApiKey) set.anthropicKeyEnc = encryptSecret(patch.anthropicApiKey);
  if (patch.openaiApiKey) set.openaiKeyEnc = encryptSecret(patch.openaiApiKey);
  if (patch.geminiApiKey) set.geminiKeyEnc = encryptSecret(patch.geminiApiKey);
  if (patch.pexelsApiKey) set.pexelsKeyEnc = encryptSecret(patch.pexelsApiKey);
  if (patch.unsplashApiKey) set.unsplashKeyEnc = encryptSecret(patch.unsplashApiKey);
  if (patch.perplexityApiKey) set.perplexityKeyEnc = encryptSecret(patch.perplexityApiKey);
  if (patch.falApiKey) set.falKeyEnc = encryptSecret(patch.falApiKey);
  if (patch.ideogramApiKey) set.ideogramKeyEnc = encryptSecret(patch.ideogramApiKey);
  if (patch.elevenlabsApiKey) set.elevenlabsKeyEnc = encryptSecret(patch.elevenlabsApiKey);
  if (patch.pixabayApiKey) set.pixabayKeyEnc = encryptSecret(patch.pixabayApiKey);
  if (patch.indexNowKey !== undefined) set.indexnowKey = patch.indexNowKey.trim() || null;
  await withTenant(tenantId, (tx) => tx.update(schema.tenantAiSettings).set(set).where(eq(schema.tenantAiSettings.tenantId, tenantId)));
}

/** Blog görsel kaynakları için çözülmüş anahtarlar (yalnız sunucu tarafı — istemciye asla dönmez).
 * gemini = AI görsel üretimi (Gemini 2.5 Flash Image); sohbet için kullanılan gemini anahtarıyla aynıdır. */
export interface TenantImageProviderKeys { pexels: string | null; unsplash: string | null; gemini: string | null; fal: string | null; ideogram: string | null }
export async function getImageProviderKeysForTenant(tenantId: string): Promise<TenantImageProviderKeys> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
    return {
      pexels: r?.pexelsKeyEnc ? decryptSecret(r.pexelsKeyEnc) : null,
      unsplash: r?.unsplashKeyEnc ? decryptSecret(r.unsplashKeyEnc) : null,
      gemini: r?.geminiKeyEnc ? decryptSecret(r.geminiKeyEnc) : null,
      fal: r?.falKeyEnc ? decryptSecret(r.falKeyEnc) : null,
      ideogram: r?.ideogramKeyEnc ? decryptSecret(r.ideogramKeyEnc) : null,
    };
  });
}

/** Ürün videosu sağlayıcı anahtarları (yalnız sunucu/worker — istemciye dönmez). */
export interface VideoProviderKeys { gemini: string | null; elevenlabs: string | null; fal: string | null; pexels: string | null; pixabay: string | null }
export async function getVideoProviderKeysForTenant(tenantId: string): Promise<VideoProviderKeys> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
    const dec = (v: string | null | undefined) => (v ? decryptSecret(v) : null);
    return { gemini: dec(r?.geminiKeyEnc), elevenlabs: dec(r?.elevenlabsKeyEnc), fal: dec(r?.falKeyEnc), pexels: dec(r?.pexelsKeyEnc), pixabay: dec(r?.pixabayKeyEnc) };
  });
}

/** AI Görünürlük motorları için çözülmüş anahtarlar (yalnız sunucu — istemciye dönmez). */
/** gemini = ilk anahtar (geriye uyum); geminiKeys = denenecek sıra: Ücretsiz Modeller'deki Google AI Studio bağlantıları ÖNCE
 *  (ücretsiz katman, aramalı ölçüme yeter), sonra Entegrasyonlar'daki ana Gemini anahtarı. */
export interface VisibilityKeys { perplexity: string | null; gemini: string | null; geminiKeys: { key: string; free: boolean }[] }
export async function getVisibilityKeysForTenant(tenantId: string): Promise<VisibilityKeys> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
    const conns = await tx.select().from(schema.tenantAiConnections).where(eq(schema.tenantAiConnections.tenantId, tenantId));
    const geminiKeys: { key: string; free: boolean }[] = [];
    for (const c of conns) {
      if (!c.enabled || !c.apiKeyEnc || !/generativelanguage\.googleapis\.com/.test(c.baseUrl)) continue;
      try { geminiKeys.push({ key: decryptSecret(c.apiKeyEnc), free: true }); } catch { /* bozuk anahtar atlanır */ }
    }
    if (r?.geminiKeyEnc) { const k = decryptSecret(r.geminiKeyEnc); if (!geminiKeys.some((g) => g.key === k)) geminiKeys.push({ key: k, free: false }); }
    return {
      perplexity: r?.perplexityKeyEnc ? decryptSecret(r.perplexityKeyEnc) : null,
      gemini: geminiKeys[0]?.key ?? null,
      geminiKeys,
    };
  });
}

/** Tenant'ın seçtiği model (global katalog) + kendi çözülmüş API anahtarı. Yerleşik model/anahtar yoksa yönlendirmedeki
 *  ilk çalıştırılabilir adım (ör. yalnız ücretsiz Groq bağlantısı olan hesap) döner. Hiçbiri yoksa null. */
export async function getActiveAiConfigForTenant(tenantId: string, selectedModelId?: string): Promise<ActiveAiConfig | null> {
  const builtin = await withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
    if (!r) return null;
    const modelId = selectedModelId ?? r.activeAiModelId;
    if (!modelId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(modelId)) return null;
    // aiModels global katalog (RLS'siz) — aynı tx ile okunabilir.
    const [m] = await tx.select().from(schema.aiModels).where(eq(schema.aiModels.id, modelId)).limit(1);
    if (!m || !m.isActive || !["openai", "anthropic", "gemini"].includes(m.provider)) return null;
    const provider = m.provider as AiProviderKind;
    const enc = provider === "openai" ? r.openaiKeyEnc : provider === "gemini" ? r.geminiKeyEnc : r.anthropicKeyEnc;
    if (!enc) return null;
    return { provider, modelId: m.modelId, apiKey: decryptSecret(enc), tenantId } as ActiveAiConfig;
  });
  if (builtin || selectedModelId) return builtin;
  for (const g of ["content", ...AI_GROUPS.filter((x) => x !== "content")] as const) {
    const [first] = await resolveAiRoute(tenantId, g);
    if (first) return first;
  }
  return null;
}
