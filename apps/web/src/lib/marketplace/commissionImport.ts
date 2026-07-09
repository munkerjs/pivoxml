import type { ActiveAiConfig } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";

export interface ParsedCommission { category: string; rate: number }

/** Serbest metinden (Trendyol komisyon PDF/tablosu) kategori→komisyon% çiftlerini AI ile çıkarır. */
export async function extractCommissionsFromText(cfg: ActiveAiConfig, text: string): Promise<ParsedCommission[]> {
  const trimmed = text.slice(0, 24000); // token sınırı için kırp
  const system = "Sen bir veri çıkarım aracısın. Verilen metin bir pazaryeri (Trendyol) KATEGORİ KOMİSYON tablosudur. " +
    "Her satırdaki kategori adını ve komisyon yüzdesini çıkar. SADECE geçerli JSON döndür: " +
    '{"items":[{"category":"<kategori adı>","rate":<sayı>}]}. rate yüzde SAYISIDIR (ör. 15.5). ' +
    "Yüzde işareti, virgül-ondalık veya 'komisyon' gibi kelimeleri temizle. Kategori yoksa/oran yoksa o satırı atla.";
  const user = "Komisyon tablosu metni:\n\n" + trimmed;
  const raw = await generateText(cfg, system, user, 4000, { json: true, feature: "commission_import" });
  if (!raw || !raw.trim()) throw new Error("AI boş yanıt döndürdü — metni kısaltıp tekrar deneyin veya farklı bir model seçin.");
  let obj: { items?: { category?: string; rate?: number | string }[] };
  try { obj = extractJson<{ items?: { category?: string; rate?: number | string }[] }>(raw); }
  catch { throw new Error("AI yanıtı ayrıştırılamadı (geçersiz JSON). Daha kısa/temiz bir metinle tekrar deneyin."); }
  const items = obj.items ?? [];
  const out: ParsedCommission[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const category = String(it.category ?? "").trim();
    const rate = typeof it.rate === "number" ? it.rate : parseFloat(String(it.rate ?? "").replace(",", ".").replace(/[^0-9.]/g, ""));
    if (!category || !isFinite(rate) || rate < 0 || rate > 100) continue;
    const key = category.toLocaleLowerCase("tr-TR");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ category, rate: Math.round(rate * 100) / 100 });
  }
  return out;
}
