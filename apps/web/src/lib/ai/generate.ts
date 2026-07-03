import type { ActiveAiConfig } from "@velocity/db";

/** Sağlayıcıdan (Anthropic/OpenAI/Gemini) metin üretir. Düz metin döner. */
export async function generateText(cfg: ActiveAiConfig, system: string, user: string, maxTokens = 2000): Promise<string> {
  if (cfg.provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    return (j.content?.[0]?.text ?? "").trim();
  }
  if (cfg.provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.modelId, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    return (j.choices?.[0]?.message?.content ?? "").trim();
  }
  if (cfg.provider === "gemini") {
    const model = cfg.modelId.replace(/^models\//, "");
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text().catch(() => "")}`.slice(0, 300));
    const j = await res.json();
    const parts = (j.candidates?.[0]?.content?.parts ?? []) as { text?: string }[];
    return parts.map((p) => p.text ?? "").join("").trim();
  }
  throw new Error(`Bu sağlayıcı (${cfg.provider}) henüz desteklenmiyor.`);
}

/** Metinden ilk JSON nesnesini çıkarıp parse eder (model bazen ```json ile sarar). */
export function extractJson<T>(text: string): T {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf("{"), end = s.lastIndexOf("}");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  return JSON.parse(s) as T;
}
