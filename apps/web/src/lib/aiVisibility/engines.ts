import type { EngineResponse } from "./analyze";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Perplexity chat/completions yanıtından metin + citations. */
export function parsePerplexity(j: any): EngineResponse {
  return {
    text: String(j?.choices?.[0]?.message?.content ?? "").trim(),
    citations: Array.isArray(j?.citations) ? j.citations.map(String) : [],
  };
}

/** Gemini generateContent (googleSearch grounding) yanıtından metin + kaynak URL'leri. */
export function parseGemini(j: any): EngineResponse {
  const parts = (j?.candidates?.[0]?.content?.parts ?? []) as { text?: string }[];
  const chunks = (j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) as { web?: { uri?: string } }[];
  const citations = chunks.map((c) => c?.web?.uri).filter((u): u is string => !!u);
  return { text: parts.map((p) => p.text ?? "").join("").trim(), citations };
}

async function callJson(provider: string, url: string, init: RequestInit): Promise<any> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) }); }
  catch (e) { throw new Error(`${provider} bağlantı hatası: ${(e as Error).message}`); }
  if (!res.ok) throw new Error(`${provider} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

export interface EngineResult extends EngineResponse { usage?: { input: number; output: number } }

/** Perplexity sonar — web-grounded, citations döner. */
export async function askPerplexity(apiKey: string, prompt: string): Promise<EngineResult> {
  const j = await callJson("Perplexity", "https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ model: "sonar", messages: [{ role: "user", content: prompt }] }),
  });
  const r = parsePerplexity(j);
  return { ...r, usage: j?.usage ? { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 } : undefined };
}

/** Gemini + googleSearch grounding — groundingMetadata kaynaklarını döner. */
export async function askGemini(apiKey: string, model: string, prompt: string): Promise<EngineResult> {
  const m = model.replace(/^models\//, "");
  const j = await callJson("Gemini", `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ googleSearch: {} }] }),
  });
  const r = parseGemini(j);
  const um = j?.usageMetadata;
  return { ...r, usage: um ? { input: um.promptTokenCount ?? 0, output: (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0) } : undefined };
}
