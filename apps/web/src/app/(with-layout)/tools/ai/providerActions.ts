"use server";
// Entegrasyonlar > Ücretsiz Modeller: OpenAI uyumlu sağlayıcı bağlantıları + görev grubu yönlendirmesi.
import {
  listAiConnections, saveAiConnection, deleteAiConnection, getAiConnectionSecret, getAiRouting, saveAiRouting, resolveAiRoute,
  listAiModels, getTenantAiSettings, type AiConnectionView, type AiRouting, type AiConnModel, type AiGroup,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { assertPublicUrl, safeFetch } from "@/lib/safeFetch";
import { clearAiRouteCache } from "@/lib/ai/generate";
import { presetById } from "@/lib/ai/providerPresets";

export interface BuiltinModelOption { ref: string; provider: string; modelId: string; label: string; inputUsd: number; outputUsd: number }
export interface ProvidersData { connections: AiConnectionView[]; routing: AiRouting; builtin: BuiltinModelOption[] }

async function tid(): Promise<string> { const t = await currentTenantId(); if (!t) throw new Error("Oturum yok."); return t; }

export async function getProvidersData(): Promise<ProvidersData> {
  const t = await tid();
  const [connections, routing, models, settings] = await Promise.all([listAiConnections(t), getAiRouting(t), listAiModels(), getTenantAiSettings(t)]);
  const has = { openai: settings.openaiKeySet, anthropic: settings.anthropicKeySet, gemini: settings.geminiKeySet } as Record<string, boolean>;
  const builtin = models.filter((m) => m.isActive && has[m.provider] && !/image/i.test(m.modelId)).map((m) => ({
    ref: `builtin:${m.id}`, provider: m.provider, modelId: m.modelId, label: m.label, inputUsd: Number(m.inputCostPer1m) || 0, outputUsd: Number(m.outputCostPer1m) || 0,
  }));
  return { connections, routing, builtin };
}

export async function saveConnectionAction(input: { id?: string; preset: string; label: string; baseUrl: string; apiKey?: string; models: AiConnModel[]; enabled?: boolean }): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const t = await tid();
    const base = input.baseUrl.trim().replace(/\/+$/, "");
    await assertPublicUrl(base); // SSRF: iç ağ adresine istek atılmasın
    if (!input.id && !input.apiKey?.trim()) return { ok: false, error: "API anahtarı gerekli." };
    if (!input.models.length) return { ok: false, error: "En az bir model seçin." };
    const r = await saveAiConnection(t, { ...input, baseUrl: base });
    clearAiRouteCache(t);
    return { ok: true, id: r.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function setConnectionEnabled(id: string, enabled: boolean): Promise<{ ok: boolean }> {
  const t = await tid();
  const c = (await listAiConnections(t)).find((x) => x.id === id);
  if (!c) return { ok: false };
  await saveAiConnection(t, { id, preset: c.preset, label: c.label, baseUrl: c.baseUrl, models: c.models, enabled });
  clearAiRouteCache(t);
  return { ok: true };
}
export async function deleteConnectionAction(id: string): Promise<{ ok: boolean }> {
  const t = await tid(); await deleteAiConnection(t, id); clearAiRouteCache(t); return { ok: true };
}
export async function saveRoutingAction(routing: AiRouting): Promise<{ ok: boolean }> {
  const t = await tid(); await saveAiRouting(t, routing); clearAiRouteCache(t); return { ok: true };
}

/** Sağlayıcının güncel model listesi (kayıtlı bağlantının ya da formdaki anahtarla). OpenRouter'da ücretsizler işaretlenir. */
export async function fetchProviderModels(input: { connectionId?: string; preset: string; baseUrl: string; apiKey?: string }): Promise<{ ok: boolean; models?: { id: string; free: boolean | null }[]; error?: string }> {
  try {
    const t = await tid();
    let base = input.baseUrl.trim().replace(/\/+$/, ""), key = input.apiKey?.trim() || "";
    if (input.connectionId && !key) { const s = await getAiConnectionSecret(t, input.connectionId); key = s?.apiKey ?? ""; base = s?.baseUrl ?? base; }
    if (!key) return { ok: false, error: "Önce API anahtarını girin." };
    const url = input.preset === "github" ? "https://models.github.ai/catalog/models" : `${base}/models`;
    const res = await safeFetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { ok: false, error: `Sağlayıcı ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}` };
    const j = await res.json() as unknown;
    const arr = (Array.isArray(j) ? j : (j as { data?: unknown[]; models?: unknown[] }).data ?? (j as { models?: unknown[] }).models ?? []) as Record<string, unknown>[];
    const models = arr.map((m) => {
      const id = String(m.id ?? m.name ?? "").replace(/^models\//, "");
      const p = m.pricing as { prompt?: string; completion?: string } | undefined;
      const free = p ? Number(p.prompt) === 0 && Number(p.completion) === 0 : /(:free|-free)$/i.test(id) ? true : null;
      return { id, free };
    }).filter((m) => m.id && !/embed|whisper|tts|image|vision-only|guard|audio|transcribe|moderation/i.test(m.id));
    models.sort((a, b) => Number(b.free === true) - Number(a.free === true) || a.id.localeCompare(b.id));
    return { ok: true, models: models.slice(0, 400) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Tek modele çok kısa istek: anahtar + model + adres doğru mu, ne kadar hızlı? (kota tüketimi ~20 token) */
export async function testModelAction(input: { connectionId?: string; baseUrl: string; apiKey?: string; preset: string; model: string }): Promise<{ ok: boolean; ms?: number; reply?: string; error?: string }> {
  try {
    const t = await tid();
    let base = input.baseUrl.trim().replace(/\/+$/, ""), key = input.apiKey?.trim() || "";
    if (input.connectionId && !key) { const s = await getAiConnectionSecret(t, input.connectionId); key = s?.apiKey ?? ""; base = s?.baseUrl ?? base; }
    if (!key) return { ok: false, error: "API anahtarı yok." };
    return await ping(base, key, input.model, input.preset);
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
async function ping(base: string, key: string, model: string, preset: string): Promise<{ ok: boolean; ms?: number; reply?: string; error?: string }> {
  const t0 = Date.now();
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "content-type": "application/json" };
  if (preset === "openrouter") { headers["HTTP-Referer"] = "https://pivoxml.com"; headers["X-Title"] = "PivoXML"; }
  const res = await safeFetch(`${base}/chat/completions`, { method: "POST", headers, signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({ model, max_tokens: 40, messages: [{ role: "user", content: "Türkçe tek cümleyle kendini tanıt." }] }) });
  const ms = Date.now() - t0;
  if (!res.ok) {
    const txt = (await res.text().catch(() => "")).slice(0, 200);
    const hint = res.status === 401 || res.status === 403 ? "Anahtar geçersiz ya da izin yok." : res.status === 404 ? "Model adı bulunamadı." : res.status === 429 ? "Kota/hız sınırı — biraz sonra tekrar deneyin." : "";
    return { ok: false, ms, error: `${res.status} ${hint} ${txt}`.trim() };
  }
  const j = await res.json() as { choices?: { message?: { content?: string } }[] };
  return { ok: true, ms, reply: String(j.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim().slice(0, 160) };
}

/** Bir grubun rotasını baştan sona dener: hangi adım çalışıyor, ne kadar hızlı. */
export async function testRouteAction(group: AiGroup): Promise<{ steps: { label: string; ok: boolean; ms?: number; error?: string }[] }> {
  const t = await tid();
  const route = await resolveAiRoute(t, group);
  const steps: { label: string; ok: boolean; ms?: number; error?: string }[] = [];
  for (const c of route) {
    const label = c.label ?? `${c.provider} · ${c.modelId}`;
    if (c.provider !== "openai_compat" || !c.baseUrl) { steps.push({ label, ok: true, error: "Yerleşik model (Entegrasyonlar anahtarı) — test atlandı." }); continue; }
    const r = await ping(c.baseUrl, c.apiKey, c.modelId, c.vendor ?? "").catch((e) => ({ ok: false, error: (e as Error).message, ms: undefined }));
    steps.push({ label, ok: r.ok, ms: r.ms, error: r.ok ? undefined : r.error });
  }
  return { steps };
}

/** Bağlantı formu için ön ayar özeti (sunucu tarafında da aynı kaynak). */
export async function presetInfo(id: string) { return presetById(id); }

/** Ürün ekranı vb. için: bir iş türünde AI isteğinin hangi sırayla hangi modellere gideceği (etiketler). */
export async function aiRouteSummary(group: AiGroup): Promise<{ steps: { label: string; free: boolean }[] }> {
  const t = await tid();
  const route = await resolveAiRoute(t, group);
  return { steps: route.map((c) => ({ label: c.label ?? c.modelId, free: (c.inputUsd ?? 1) === 0 && (c.outputUsd ?? 1) === 0 })) };
}
