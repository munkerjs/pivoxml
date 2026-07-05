import { generateText, extractJson } from "@/lib/ai/generate";
import type { ActiveAiConfig } from "@velocity/db";

/** Marka + kategoriden, MARKA İÇERMEYEN satın-alma niyetli sorular üretir (görünürlük ölçümü için).
 * Sorular marka adı içermemeli — yoksa mention yapay olarak şişer. */
export async function generateVisibilityPrompts(cfg: ActiveAiConfig, brand: string, category: string, count = 10): Promise<string[]> {
  const sys = "Sen tüketici arama davranışı uzmanısın. Verilen kategori için gerçek alıcıların bir yapay zekâya soracağı, satın-alma niyetli soruları üret. Sorular MARKA ADI İÇERMEMELİ (jenerik olmalı).";
  const user = `Kategori: "${category}". Marka bağlamı (yalnızca alaka için; soruların İÇİNE KOYMA): "${brand}". ${count} adet Türkçe, kısa, doğal soru üret. Yalnızca JSON döndür: {"questions": ["...", "..."]}`;
  const raw = await generateText(cfg, sys, user, 1500, { feature: "ai_visibility" });
  const obj = extractJson<{ questions?: string[] }>(raw);
  return (obj.questions ?? []).map((q) => String(q).trim()).filter(Boolean).slice(0, count);
}
