import { logAiUsage, getTenantLimit, countAiRequestsThisMonth, resolveAiRoute, type ActiveAiConfig, type AiGroup } from "@velocity/db";

/** Her isteği arka planda loglar (başarı/başarısız, token'sız dahil); loglama üretimi ASLA bozmaz. */
function recordUsage(cfg: ActiveAiConfig, inTok: number, outTok: number, feature?: string, status: "ok" | "error" = "ok") {
  if (!cfg.tenantId) return;
  void logAiUsage({
    tenantId: cfg.tenantId, userId: cfg.userId ?? null, feature: feature ?? null, status,
    provider: cfg.vendor ?? cfg.provider, modelId: cfg.modelId,
    inputTokens: Math.max(0, Math.round(inTok)), outputTokens: Math.max(0, Math.round(outTok)),
    ...(cfg.inputUsd != null && cfg.outputUsd != null ? { inputUsdPer1m: cfg.inputUsd, outputUsdPer1m: cfg.outputUsd } : {}),
  }).catch(() => {});
}

/** Sağlayıcı HTTP hatası: durum kodu + (varsa) Retry-After saniyesi → yönlendirme hangi modele geçeceğine buradan karar verir. */
export class AiHttpError extends Error {
  constructor(message: string, public status: number, public retryAfterSec: number | null) { super(message); }
}
async function httpError(provider: string, res: Response): Promise<AiHttpError> {
  const ra = Number(res.headers.get("retry-after"));
  return new AiHttpError(`${provider} ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300), res.status, Number.isFinite(ra) && ra > 0 ? ra : null);
}

/** fetch'i zaman aşımı + anlaşılır hata mesajıyla sarar ("fetch failed" yerine gerçek sebep). */
async function callApi(provider: string, url: string, init: RequestInit, timeoutMs = 90_000): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const err = e as Error & { cause?: { message?: string; code?: string } };
    if (err.name === "TimeoutError") throw new Error(`${provider}: istek zaman aşımına uğradı (${Math.round(timeoutMs / 1000)}sn).`);
    const detail = err.cause?.message || err.cause?.code || err.message || "bilinmeyen ağ hatası";
    throw new Error(`${provider} bağlantı hatası: ${detail} — API adresine erişim (ağ/DNS/firewall) veya model adı kontrol edilmeli.`);
  }
}

/** Sağlayıcıdan (Anthropic/OpenAI/Gemini) metin üretir. Düz metin döner.
 * opts.json=false → Gemini JSON modu KAPANIR (HTML/düz metin çıktıları için; varsayılan JSON modu açık). */
export interface AiUsage { inputTokens: number; outputTokens: number }
export interface GenerateOptions {
  /** Gemini 2.5 için çıktı bütçesi içindeki düşünme payı; diğer modellerde gönderilmez. */
  thinkingBudget?: number;
  images?: { mimeType: string; base64: string }[];
  json?: boolean; feature?: string;
  /** Planlı/bütçeli üretimde eksik kullanım veya kesik çıktı başarı sayılmaz. */
  strict?: boolean;
  /** Yalnız atomik SEO çağrı rezervasyonundan sonra; eski sayım kontrolünü iki kez uygulama. */
  quotaReserved?: boolean;
  onUsage?: (usage: AiUsage) => Promise<void>;
  /** Yalnız ücretsiz (0 fiyatlı) rota modelleri: hepsi kotadaysa ücretli modele GEÇMEZ, AiFreeExhaustedError atar. */
  freeOnly?: boolean;
  /** Sağlayıcı isteği zaman aşımı (varsayılan 90 sn). Uzun yazılar tek istekte daha uzun sürebilir. */
  timeoutMs?: number;
}
/** freeOnly çağrıda kullanılabilir ücretsiz model kalmadı (kota/hata beklemesi) — retryAfterMs sonra tekrar denenebilir. */
export class AiFreeExhaustedError extends Error {
  constructor(public retryAfterMs: number, message = "Ücretsiz modellerin kotası şu an dolu.") { super(message); }
}
/** Görev grubu: yönlendirme (Entegrasyonlar > Ücretsiz Modeller) özellik adına göre bu gruplardan birini kullanır. */
export function aiGroupOf(feature?: string | null): AiGroup {
  const f = feature ?? "";
  if (f.startsWith("seo")) return "seo";
  if (f.startsWith("assistant") || f.startsWith("growth")) return "assistant";
  if (["product-analysis", "commission_import", "purchasing_email", "category-consolidate", "ai_visibility"].includes(f) || f.startsWith("desi")) return "analysis";
  return "content";
}

// Kota/hata alan modeli bir süre atla (süreç içi). Anahtar = kaynak + model.
const cooldown = new Map<string, number>();
const coolKey = (c: ActiveAiConfig) => `${c.ref ?? c.provider}|${c.modelId}`;
function coolFor(e: unknown): number {
  if (e instanceof AiHttpError) {
    if (e.status === 429) {
      if (e.retryAfterSec) return Math.min(e.retryAfterSec, 6 * 3600) * 1000;
      return /day|daily|per.?day|quota|günlük|RPD|TPD/i.test(e.message) ? 3600_000 : 60_000;
    }
    if (e.status === 401 || e.status === 403) return 3600_000;   // anahtar geçersiz/izin yok
    if (e.status === 404 || e.status === 400) return 15 * 60_000; // model yok / istek desteklenmiyor
    return 30_000;                                                // 5xx
  }
  return 30_000;                                                  // ağ/zaman aşımı
}
const routeCache = new Map<string, { at: number; cfgs: ActiveAiConfig[] }>();
async function routeFor(tenantId: string, group: AiGroup): Promise<ActiveAiConfig[]> {
  const k = `${tenantId}:${group}`;
  const hit = routeCache.get(k);
  if (hit && Date.now() - hit.at < 30_000) return hit.cfgs;
  const cfgs = await resolveAiRoute(tenantId, group).catch(() => [] as ActiveAiConfig[]);
  routeCache.set(k, { at: Date.now(), cfgs });
  return cfgs;
}
/** Yönlendirme ayarı değişince önbelleği boşalt (Entegrasyonlar kaydı). */
export function clearAiRouteCache(tenantId?: string) {
  for (const k of [...routeCache.keys()]) if (!tenantId || k.startsWith(tenantId)) routeCache.delete(k);
  if (!tenantId) cooldown.clear();
}

/** Metin üretimi. Bütçeli (strict/onUsage) çağrılar verilen modelle; diğerleri tenant yönlendirmesiyle sırayla denenir:
 *  ücretsiz model kotaya takılırsa/hata verirse otomatik olarak sıradaki modele geçilir, en sonda hesabın aktif modeli. */
export async function generateText(cfg: ActiveAiConfig, system: string, user: string, maxTokens = 2000, opts?: GenerateOptions): Promise<string> {
  // Paket kotası: aylık AI istek limiti (maxAiRequestsPerMonth). Tüm AI metin üretimi buradan geçer
  // (blog/analiz/MSC içerik/worker), tek noktadan zorlanır. Limit tanımsız → sınırsız.
  if (cfg.tenantId && !opts?.quotaReserved) {
    const monthlyLimit = await getTenantLimit(cfg.tenantId, "maxAiRequestsPerMonth");
    if (monthlyLimit != null && (await countAiRequestsThisMonth(cfg.tenantId)) >= monthlyLimit) {
      throw new Error(`Aylık AI istek kotanız doldu (${monthlyLimit}). Paketinizi yükseltin ya da bir sonraki ayı bekleyin.`);
    }
  }
  const budgeted = !!(opts?.strict || opts?.onUsage);
  const route = !budgeted && cfg.tenantId ? await routeFor(cfg.tenantId, aiGroupOf(opts?.feature)) : [];
  const isFree = (c: ActiveAiConfig) => c.inputUsd === 0 && c.outputUsd === 0;
  let chain = [...route, ...(route.some((r) => r.provider === cfg.provider && r.modelId === cfg.modelId && (r.baseUrl ?? "") === (cfg.baseUrl ?? "")) ? [] : [cfg])]
    .map((c) => ({ ...c, userId: c.userId ?? cfg.userId, tenantId: c.tenantId ?? cfg.tenantId }));
  if (opts?.freeOnly) {
    chain = chain.filter(isFree);
    if (!chain.length) throw new AiFreeExhaustedError(0, "Ücretsiz model tanımlı değil. Entegrasyonlar > Ücretsiz Modeller'den bir sağlayıcı bağlayın.");
    const t = Date.now();
    const readyFree = chain.filter((c) => (cooldown.get(coolKey(c)) ?? 0) <= t);
    if (!readyFree.length) throw new AiFreeExhaustedError(Math.max(5_000, Math.min(...chain.map((c) => (cooldown.get(coolKey(c)) ?? t) - t))));
    chain = readyFree;
  }
  if (chain.length === 1 && !opts?.freeOnly) return generateOnce(chain[0], system, user, maxTokens, opts);
  const now = Date.now();
  const ready = opts?.freeOnly ? chain : chain.filter((c) => (cooldown.get(coolKey(c)) ?? 0) <= now);
  let last: unknown = null;
  for (const c of ready.length ? ready : chain) {
    try { return await generateOnce(c, system, user, maxTokens, opts); }
    catch (e) { last = e; cooldown.set(coolKey(c), Date.now() + coolFor(e)); }
  }
  if (opts?.freeOnly) {
    const t = Date.now();
    throw new AiFreeExhaustedError(Math.max(5_000, Math.min(...chain.map((c) => (cooldown.get(coolKey(c)) ?? t) - t))), `Ücretsiz modeller şu an yanıt vermiyor (${last instanceof Error ? last.message.slice(0, 160) : "kota"}).`);
  }
  throw last instanceof Error ? new Error(`Yönlendirmedeki modellerin hiçbiri yanıt vermedi. Son hata: ${last.message}`.slice(0, 500)) : new Error("AI yanıt vermedi.");
}

async function generateOnce(cfg: ActiveAiConfig, system: string, user: string, maxTokens: number, opts?: GenerateOptions): Promise<string> {
  const feature = opts?.feature;
  const finish = async (text: string, input: unknown, output: unknown, truncated = false): Promise<string> => {
    const valid = typeof input === "number" && typeof output === "number" && Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0;
    if (opts?.strict && !valid) throw new Error("AI kullanım bilgisi alınamadı; maliyet belirsiz.");
    const usage = { inputTokens: valid ? input as number : 0, outputTokens: valid ? output as number : 0 };
    if (valid) await opts?.onUsage?.(usage);
    recordUsage(cfg, usage.inputTokens, usage.outputTokens, feature);
    if (opts?.strict && truncated) throw new Error("AI çıktısı token sınırında kesildi; içerik kaydedilmedi.");
    return text.trim();
  };
  try {
  if (cfg.provider === "openai_compat") {
    if (!cfg.baseUrl) throw new Error("Bağlantı adresi tanımsız.");
    const name = cfg.vendor ?? "AI";
    const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" };
    if (cfg.vendor === "openrouter") { headers["HTTP-Referer"] = "https://pivoxml.com"; headers["X-Title"] = "PivoXML"; }
    const content = opts?.images?.length ? [...opts.images.map(i => ({ type: "image_url", image_url: { url: `data:${i.mimeType};base64,${i.base64}` } })), { type: "text", text: user }] : user;
    // Bütçesiz çağrıda geniş çıktı payı: düşünen modeller (Gemini 2.5 Flash, gpt-oss…) düşünme token'ını da bu sınırdan harcar.
    const maxOut = opts?.strict ? maxTokens : Math.max(maxTokens, 8192);
    const body = (json: boolean) => JSON.stringify({ model: cfg.modelId, max_tokens: maxOut, temperature: 0.4, messages: [{ role: "system", content: system }, { role: "user", content }], ...(json ? { response_format: { type: "json_object" } } : {}) });
    const url = `${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    let res = await callApi(name, url, { method: "POST", headers, body: body(opts?.json !== false) }, opts?.timeoutMs);
    // Bazı modeller JSON modunu desteklemez → bir kez JSON modu olmadan dene (çıktıdan JSON yine ayıklanır).
    if (res.status === 400 && opts?.json !== false) {
      const txt = await res.clone().text().catch(() => "");
      if (/response_format|json_object|json mode/i.test(txt)) res = await callApi(name, url, { method: "POST", headers, body: body(false) }, opts?.timeoutMs);
    }
    if (!res.ok) throw await httpError(name, res);
    const j = await res.json();
    // Akıl yürüten modeller (DeepSeek-R1, Qwen…) <think> bloğu döndürebilir → çıktıdan at.
    const text = String(j.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "");
    return await finish(text, j.usage?.prompt_tokens, j.usage?.completion_tokens, j.choices?.[0]?.finish_reason === "length");
  }
  if (cfg.provider === "anthropic") {
    const res = await callApi("Anthropic", "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, system, messages: [{ role: "user", content: opts?.images?.length ? [...opts.images.map(i => ({ type: "image", source: { type: "base64", media_type: i.mimeType, data: i.base64 } })), { type: "text", text: user }] : user }] }),
    }, opts?.timeoutMs);
    if (!res.ok) throw await httpError("Anthropic", res);
    const j = await res.json();
    return await finish(j.content?.[0]?.text ?? "", j.usage?.input_tokens, j.usage?.output_tokens, j.stop_reason === "max_tokens");
  }
  if (cfg.provider === "openai") {
    const res = await callApi("OpenAI", "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: opts?.images?.length ? [...opts.images.map(i => ({ type: "image_url", image_url: { url: `data:${i.mimeType};base64,${i.base64}` } })), { type: "text", text: user }] : user }] }),
    }, opts?.timeoutMs);
    if (!res.ok) throw await httpError("OpenAI", res);
    const j = await res.json();
    return await finish(j.choices?.[0]?.message?.content ?? "", j.usage?.prompt_tokens, j.usage?.completion_tokens, j.choices?.[0]?.finish_reason === "length");
  }
  if (cfg.provider === "gemini") {
    const model = cfg.modelId.replace(/^models\//, "");
    const thinking = opts?.thinkingBudget;
    const boundedThinking = thinking !== undefined && /^gemini-2\.5-(?:pro|flash)(?:-preview(?:-|$)|$)/.test(model);
    if (boundedThinking && (!Number.isInteger(thinking) || thinking < 128 || thinking >= maxTokens)) throw new Error("Geçersiz düşünme bütçesi.");
    const res = await callApi("Gemini", `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [...(opts?.images ?? []).map(i => ({ inlineData: { mimeType: i.mimeType, data: i.base64 } })), { text: user }] }],
        // 2.5-pro "thinking" token yiyor → bütçeye pay bırak. JSON modu yalnız JSON bekleyen çağrılarda
        // (opts.json !== false); HTML/düz metin çıktılarda kapalı olmalı yoksa çıktı bozulur.
        generationConfig: { ...(boundedThinking ? { thinkingConfig: { thinkingBudget: thinking } } : {}), maxOutputTokens: opts?.strict ? maxTokens : Math.max(maxTokens, 8192), ...(opts?.json === false ? {} : { responseMimeType: "application/json" }) },
      }),
    }, opts?.timeoutMs);
    if (!res.ok) throw await httpError("Gemini", res);
    const j = await res.json();
    const um = j.usageMetadata ?? {};
    const parts = (j.candidates?.[0]?.content?.parts ?? []) as { text?: string; thought?: boolean }[];
    const validCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
    const thoughts = um.thoughtsTokenCount ?? 0;
    // Düşünme sırasında kesilen yanıtta candidatesTokenCount bulunmayabilir.
    // Sağlayıcının toplam sayacı varsa çıktı maliyetini yine doğru kaydet.
    const output = validCount(um.candidatesTokenCount) && validCount(thoughts)
      ? um.candidatesTokenCount + thoughts
      : um.candidatesTokenCount == null && validCount(um.totalTokenCount) && validCount(um.promptTokenCount) && validCount(thoughts) && um.totalTokenCount >= um.promptTokenCount + thoughts && !um.toolUsePromptTokenCount
        ? um.totalTokenCount - um.promptTokenCount : undefined;
    return await finish(parts.filter(p => !p.thought).map((p) => p.text ?? "").join(""), um.promptTokenCount, output, j.candidates?.[0]?.finishReason === "MAX_TOKENS");
  }
  throw new Error(`Bu sağlayıcı (${cfg.provider}) henüz desteklenmiyor.`);
  } catch (e) {
    recordUsage(cfg, 0, 0, feature, "error");
    throw e;
  }
}

/** Metinden ilk JSON değerini (nesne VEYA dizi) çıkarıp parse eder (model bazen ```json ile sarar). */
export function extractJson<T>(text: string): T {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  // İlk yapısal karakter '[' ise DİZİ, aksi halde NESNE olarak kırp — dizi kökü de desteklensin
  // (aksi halde '{' araması '['yi siler, son '}' de ']'yi düşürerek "[{...}]" bozulurdu).
  const oi = s.indexOf("{");
  const ai = s.indexOf("[");
  const isArr = ai >= 0 && (oi < 0 || ai < oi);
  const openCh = isArr ? "[" : "{";
  const closeCh = isArr ? "]" : "}";
  const start = s.indexOf(openCh);
  if (start > 0) s = s.slice(start);
  const end = s.lastIndexOf(closeCh);
  const sliced = end > 0 ? s.slice(0, end + 1) : s;
  try {
    return JSON.parse(sliced) as T;
  } catch {
    // Kesik/bozuk JSON (ör. token limiti) → dengeli olacak şekilde onarmayı dene.
    return JSON.parse(repairJson(s)) as T;
  }
}

/** Kesik JSON'ı, açık string/paranteze göre kapatarak parse edilebilir hale getirir. */
function repairJson(s: string): string {
  let out = "";
  let inStr = false, esc = false;
  const stack: string[] = [];
  for (const ch of s) {
    out += ch;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
  }
  // Yarıda kalan string'i, olası eksik değeri ve açık parantezleri kapat.
  out = out.replace(/,\s*$/, "");
  if (inStr) out += '"';
  out = out.replace(/:\s*$/, ": null").replace(/,\s*$/, "");
  while (stack.length) out += stack.pop();
  return out;
}
