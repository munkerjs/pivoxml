import { logAiUsage, getTenantLimit, countAiRequestsThisMonth, type ActiveAiConfig } from "@velocity/db";

/** Her isteği arka planda loglar (başarı/başarısız, token'sız dahil); loglama üretimi ASLA bozmaz. */
function recordUsage(cfg: ActiveAiConfig, inTok: number, outTok: number, feature?: string, status: "ok" | "error" = "ok") {
  if (!cfg.tenantId) return;
  void logAiUsage({
    tenantId: cfg.tenantId, userId: cfg.userId ?? null, feature: feature ?? null, status,
    provider: cfg.provider, modelId: cfg.modelId,
    inputTokens: Math.max(0, Math.round(inTok)), outputTokens: Math.max(0, Math.round(outTok)),
  }).catch(() => {});
}

/** fetch'i zaman aşımı + anlaşılır hata mesajıyla sarar ("fetch failed" yerine gerçek sebep). */
async function callApi(provider: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
  } catch (e) {
    const err = e as Error & { cause?: { message?: string; code?: string } };
    if (err.name === "TimeoutError") throw new Error(`${provider}: istek zaman aşımına uğradı (90sn).`);
    const detail = err.cause?.message || err.cause?.code || err.message || "bilinmeyen ağ hatası";
    throw new Error(`${provider} bağlantı hatası: ${detail} — API adresine erişim (ağ/DNS/firewall) veya model adı kontrol edilmeli.`);
  }
}

/** Sağlayıcıdan (Anthropic/OpenAI/Gemini) metin üretir. Düz metin döner.
 * opts.json=false → Gemini JSON modu KAPANIR (HTML/düz metin çıktıları için; varsayılan JSON modu açık). */
export async function generateText(cfg: ActiveAiConfig, system: string, user: string, maxTokens = 2000, opts?: { json?: boolean; feature?: string }): Promise<string> {
  const feature = opts?.feature;
  // Paket kotası: aylık AI istek limiti (maxAiRequestsPerMonth). Tüm AI metin üretimi buradan geçer
  // (blog/analiz/MSC içerik/worker), tek noktadan zorlanır. Limit tanımsız → sınırsız.
  if (cfg.tenantId) {
    const monthlyLimit = await getTenantLimit(cfg.tenantId, "maxAiRequestsPerMonth");
    if (monthlyLimit != null && (await countAiRequestsThisMonth(cfg.tenantId)) >= monthlyLimit) {
      throw new Error(`Aylık AI istek kotanız doldu (${monthlyLimit}). Paketinizi yükseltin ya da bir sonraki ayı bekleyin.`);
    }
  }
  try {
  if (cfg.provider === "anthropic") {
    const res = await callApi("Anthropic", "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    recordUsage(cfg, j.usage?.input_tokens ?? 0, j.usage?.output_tokens ?? 0, feature);
    return (j.content?.[0]?.text ?? "").trim();
  }
  if (cfg.provider === "openai") {
    const res = await callApi("OpenAI", "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    recordUsage(cfg, j.usage?.prompt_tokens ?? 0, j.usage?.completion_tokens ?? 0, feature);
    return (j.choices?.[0]?.message?.content ?? "").trim();
  }
  if (cfg.provider === "gemini") {
    const model = cfg.modelId.replace(/^models\//, "");
    const res = await callApi("Gemini", `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        // 2.5-pro "thinking" token yiyor → bütçeye pay bırak. JSON modu yalnız JSON bekleyen çağrılarda
        // (opts.json !== false); HTML/düz metin çıktılarda kapalı olmalı yoksa çıktı bozulur.
        generationConfig: { maxOutputTokens: Math.max(maxTokens, 8192), ...(opts?.json === false ? {} : { responseMimeType: "application/json" }) },
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    const um = j.usageMetadata ?? {};
    recordUsage(cfg, um.promptTokenCount ?? 0, (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0), feature);
    const parts = (j.candidates?.[0]?.content?.parts ?? []) as { text?: string }[];
    return parts.map((p) => p.text ?? "").join("").trim();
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
