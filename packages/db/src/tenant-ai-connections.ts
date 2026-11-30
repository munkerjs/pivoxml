// Ek AI sağlayıcıları (OpenAI uyumlu API) + görev grubuna göre sıralı model yönlendirmesi.
// Yönlendirme adımı: { ref, model } — ref = "builtin:<ai_models.id>" (Entegrasyonlar'daki OpenAI/Anthropic/Gemini anahtarı)
// ya da bir tenant_ai_connections.id. Anahtarlar şifreli saklanır; istemciye asla dönmez.
import { and, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";
import type { ActiveAiConfig } from "./settings";

export type AiGroup = "seo" | "content" | "assistant" | "analysis";
export const AI_GROUPS: AiGroup[] = ["seo", "content", "assistant", "analysis"];
export interface AiRouteStep { ref: string; model: string }
export type AiRouting = Partial<Record<AiGroup, AiRouteStep[]>>;
export interface AiConnModel { id: string; label?: string; inputUsd?: number; outputUsd?: number }
export interface AiConnectionView {
  id: string; preset: string; label: string; baseUrl: string; keySet: boolean; models: AiConnModel[]; enabled: boolean; updatedAt: string;
}
export interface AiConnectionInput { id?: string; preset: string; label: string; baseUrl: string; apiKey?: string; models: AiConnModel[]; enabled?: boolean }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cleanModels = (m: unknown): AiConnModel[] => (Array.isArray(m) ? m : [])
  .map((x) => x as Record<string, unknown>)
  .filter((x) => typeof x.id === "string" && x.id.trim().length > 0 && x.id.length <= 200)
  .slice(0, 60)
  .map((x) => ({
    id: String(x.id).trim(), label: typeof x.label === "string" ? x.label.slice(0, 120) : undefined,
    inputUsd: Math.max(0, Number(x.inputUsd) || 0), outputUsd: Math.max(0, Number(x.outputUsd) || 0),
  }));
export function sanitizeRouting(x: unknown): AiRouting {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const out: AiRouting = {};
  for (const g of AI_GROUPS) {
    const steps = Array.isArray(o[g]) ? (o[g] as unknown[]) : [];
    const clean = steps.map((s) => s as Record<string, unknown>)
      .filter((s) => typeof s.ref === "string" && typeof s.model === "string" && s.model.trim() && (UUID.test(s.ref) || /^builtin:[0-9a-f-]{36}$/i.test(s.ref)))
      .slice(0, 8).map((s) => ({ ref: String(s.ref), model: String(s.model).trim().slice(0, 200) }));
    if (clean.length) out[g] = clean;
  }
  return out;
}

export async function listAiConnections(tenantId: string): Promise<AiConnectionView[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.tenantAiConnections).orderBy(schema.tenantAiConnections.createdAt);
    return rows.map((r) => ({
      id: r.id, preset: r.preset, label: r.label, baseUrl: r.baseUrl, keySet: !!r.apiKeyEnc, models: cleanModels(r.models),
      enabled: r.enabled, updatedAt: r.updatedAt.toISOString(),
    }));
  });
}

export async function saveAiConnection(tenantId: string, input: AiConnectionInput): Promise<{ id: string }> {
  const base = input.baseUrl.trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s/]+/i.test(base)) throw new Error("Bağlantı adresi https:// ile başlamalı.");
  const values = {
    preset: input.preset.slice(0, 40), label: input.label.trim().slice(0, 80) || input.preset, baseUrl: base.slice(0, 300),
    models: cleanModels(input.models), enabled: input.enabled ?? true, updatedAt: new Date(),
    ...(input.apiKey?.trim() ? { apiKeyEnc: encryptSecret(input.apiKey.trim()) } : {}),
  };
  return withTenant(tenantId, async (tx) => {
    if (input.id) {
      await tx.update(schema.tenantAiConnections).set(values).where(eq(schema.tenantAiConnections.id, input.id));
      return { id: input.id };
    }
    const [r] = await tx.insert(schema.tenantAiConnections).values({ tenantId, ...values }).returning({ id: schema.tenantAiConnections.id });
    return { id: r.id };
  });
}

/** Bağlantıyı siler ve yönlendirmedeki adımlarını da çıkarır. */
export async function deleteAiConnection(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.tenantAiConnections).where(eq(schema.tenantAiConnections.id, id));
    const [s] = await tx.select({ routing: schema.tenantAiSettings.routing }).from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId));
    if (!s) return;
    const r = sanitizeRouting(s.routing);
    for (const g of AI_GROUPS) if (r[g]) r[g] = r[g]!.filter((x) => x.ref !== id);
    await tx.update(schema.tenantAiSettings).set({ routing: r, updatedAt: new Date() }).where(eq(schema.tenantAiSettings.tenantId, tenantId));
  });
}

/** Test/model listesi için çözülmüş bağlantı (yalnız sunucu). */
export async function getAiConnectionSecret(tenantId: string, id: string): Promise<{ baseUrl: string; apiKey: string | null; preset: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.tenantAiConnections).where(eq(schema.tenantAiConnections.id, id));
    return r ? { baseUrl: r.baseUrl, preset: r.preset, apiKey: r.apiKeyEnc ? decryptSecret(r.apiKeyEnc) : null } : null;
  });
}

/** Cloudflare Workers AI hesabı (ücretsiz görsel üretimi için): Ücretsiz Modeller'deki etkin Cloudflare bağlantısı
 *  (adres …/client/v4/accounts/<hesap id>/ai/v1, anahtar = API token). Yoksa null. Yalnız sunucu. */
export async function getCloudflareAiCreds(tenantId: string): Promise<{ accountId: string; token: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.tenantAiConnections).where(eq(schema.tenantAiConnections.tenantId, tenantId));
    for (const r of rows) {
      const m = /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([0-9a-f]{32})\/ai(?:\/|$)/i.exec(r.baseUrl);
      if (!r.enabled || !m || !r.apiKeyEnc) continue;
      try { return { accountId: m[1], token: decryptSecret(r.apiKeyEnc) }; } catch { /* bozuk anahtar atlanır */ }
    }
    return null;
  });
}

export async function getAiRouting(tenantId: string): Promise<AiRouting> {
  return withTenant(tenantId, async (tx) => {
    const [s] = await tx.select({ routing: schema.tenantAiSettings.routing }).from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId));
    return sanitizeRouting(s?.routing);
  });
}
export async function saveAiRouting(tenantId: string, routing: AiRouting): Promise<void> {
  const clean = sanitizeRouting(routing);
  await withTenant(tenantId, async (tx) => {
    const [s] = await tx.select({ id: schema.tenantAiSettings.tenantId }).from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId));
    if (!s) await tx.insert(schema.tenantAiSettings).values({ tenantId, routing: clean });
    else await tx.update(schema.tenantAiSettings).set({ routing: clean, updatedAt: new Date() }).where(eq(schema.tenantAiSettings.tenantId, tenantId));
  });
}

// Kayıtlı sıra yoksa kullanılan otomatik sıra için sağlayıcı önceliği (apps/web lib/ai/providerPresets.ts rank ile aynı).
const PRESET_RANK: Record<string, number> = { google: 1, cerebras: 2, groq: 3, openrouter: 4, mistral: 5, github: 6, opencode: 7, xai: 8, deepseek: 9 };
/** Kayıtlı rota yokken: açık bağlantıların modelleri — önce ücretsizler (sağlayıcı önceliğiyle), sonra ücretliler. */
export function implicitRoute(conns: { id: string; preset: string; enabled: boolean; apiKeyEnc: string | null; models: unknown }[]): AiRouteStep[] {
  const steps: (AiRouteStep & { free: boolean; rank: number; pos: number })[] = [];
  for (const c of conns) {
    if (!c.enabled || !c.apiKeyEnc) continue;
    cleanModels(c.models).forEach((m, pos) => steps.push({ ref: c.id, model: m.id, free: !(m.inputUsd || m.outputUsd), rank: PRESET_RANK[c.preset] ?? 20, pos }));
  }
  return steps.sort((a, b) => Number(b.free) - Number(a.free) || a.rank - b.rank || a.pos - b.pos).slice(0, 8).map(({ ref, model }) => ({ ref, model }));
}

/** Bir görev grubunun yönlendirmesini çalıştırılabilir yapılandırmalara çevirir (anahtarı olmayan / kapalı adımlar atlanır).
 *  Her adım fiyatını taşır (bağlantı modelinde girilen, yerleşikte katalog fiyatı) → maliyet ve ücretsiz tespiti doğru olur. */
export async function resolveAiRoute(tenantId: string, group: AiGroup): Promise<ActiveAiConfig[]> {
  return withTenant(tenantId, async (tx) => {
    const [s] = await tx.select().from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId));
    const conns = await tx.select().from(schema.tenantAiConnections).where(eq(schema.tenantAiConnections.enabled, true));
    // Kayıtlı sıra yoksa bağlı modeller otomatik sırayla (ücretsizler önde) — bağlantı eklemek tek başına yeterli olsun.
    const saved = sanitizeRouting(s?.routing)[group] ?? [];
    const steps = saved.length ? saved : implicitRoute(conns);
    if (!steps.length) return [];
    const out: ActiveAiConfig[] = [];
    for (const st of steps) {
      if (st.ref.startsWith("builtin:")) {
        const [m] = await tx.select().from(schema.aiModels).where(and(eq(schema.aiModels.id, st.ref.slice(8)), eq(schema.aiModels.isActive, true)));
        if (!m || !s) continue;
        const enc = m.provider === "openai" ? s.openaiKeyEnc : m.provider === "gemini" ? s.geminiKeyEnc : s.anthropicKeyEnc;
        if (!enc) continue;
        out.push({ provider: m.provider as "openai", modelId: m.modelId, apiKey: decryptSecret(enc), tenantId, ref: st.ref,
          label: m.label, inputUsd: Number(m.inputCostPer1m) || 0, outputUsd: Number(m.outputCostPer1m) || 0 });
        continue;
      }
      const c = conns.find((x) => x.id === st.ref);
      if (!c || !c.apiKeyEnc) continue;
      const mm = cleanModels(c.models).find((x) => x.id === st.model);
      out.push({ provider: "openai_compat", modelId: st.model, apiKey: decryptSecret(c.apiKeyEnc), tenantId, ref: c.id, baseUrl: c.baseUrl,
        vendor: c.preset, label: `${c.label} · ${mm?.label ?? st.model}`, inputUsd: mm?.inputUsd ?? 0, outputUsd: mm?.outputUsd ?? 0 });
    }
    return out;
  });
}
