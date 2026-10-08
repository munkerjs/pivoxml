// Ölçü tahmini: önce kural (kart ölçüsü / ağırlık), AI yalnız gerekene. Worker'dan çağrılır → göreli import.
import { createHash } from "crypto";
import type { ActiveAiConfig } from "@velocity/db";
import { generateText } from "../ai/generate";

/** Ağırlığı olsa bile hacmi ağırlığından büyük olabilecek (hacimli) ürün işaretleri — ekrandan düzenlenebilir. */
export const DEFAULT_BULKY_KEYWORDS = [
  "kasa", "atx", "kablo kanal", "monitör", "monitor", "televizyon", "yazıcı", "yazici", "printer", "ups", "akü", "aku",
  "kabinet", "rack", "raf", "dolap", "sandalye", "koltuk", "masa", "koli", "karton", "stand", "tripod", "sehpa",
  "projeksiyon", "perde", "hoparlör", "subwoofer", "klima", "vantilatör", "ısıtıcı", "sobası", "çanta", "valiz",
  "bisiklet", "scooter", "matbaa", "laminasyon", "giyotin", "kağıt", "a4", "fotokopi",
];

export interface EstimateInput { mscId: string; name: string; category: string | null; brand: string | null; weight: number | null; en: number | null; boy: number | null; yukseklik: number | null }
export interface AiDims { en: number; boy: number; yukseklik: number; weight: number | null; confidence: number | null }

/** Tahminin dayandığı veri özeti: ad/kategori/marka/ağırlık değişmedikçe AI'a yeniden gidilmez. */
export function basisHash(p: Pick<EstimateInput, "name" | "category" | "brand" | "weight">): string {
  return createHash("sha1").update([p.name, p.category ?? "", p.brand ?? "", p.weight ?? ""].join("|").toLowerCase()).digest("hex").slice(0, 16);
}
const pos = (n: number | null) => n != null && Number.isFinite(n) && n > 0;
export function isBulky(p: Pick<EstimateInput, "name" | "category">, keywords: string[]): boolean {
  const text = `${p.name} ${p.category ?? ""}`.toLocaleLowerCase("tr");
  return keywords.some((k) => k.trim().length >= 2 && text.includes(k.trim().toLocaleLowerCase("tr")));
}

/** AI'a gerek var mı? Kart ölçüsü tamsa, elle girilmişse ya da aynı veriye dayalı AI tahmini varsa HAYIR.
 *  Ağırlığı olan ve hacimli görünmeyen ürün ağırlıkla hesaplanır (AI'sız); ağırlığı yok ya da hacimli → EVET. */
export function needsAi(p: EstimateInput, existing: { source: "ai" | "manual"; basisHash: string | null } | null, keywords: string[]): boolean {
  if (pos(p.en) && pos(p.boy) && pos(p.yukseklik)) return false;
  if (existing?.source === "manual") return false;
  if (existing?.source === "ai" && existing.basisHash === basisHash(p)) return false;
  return !pos(p.weight) || isBulky(p, keywords);
}

const SYSTEM = `Sen bir e-ticaret lojistik uzmanısın. Her ürün için KARGOYA VERİLECEK PAKETLİ halinin dış ölçülerini (cm) ve paketli ağırlığını (kg) tahmin et.
Ürünü adından, kategorisinden ve markasından tanı; bildiğin gerçek ürün ölçülerini kullan, ambalaj payı ekle. Birden çok adetlik paketlerde (ör. "10'lu", "koli", "paket") toplam paketi düşün.
Ağırlık verilmişse onu esas al. Emin değilsen makul ortalama ver ve confidence'ı düşür (0-1).
Yalnız şu JSON'u döndür: {"items":[{"i":0,"en":40,"boy":30,"yukseklik":20,"weightKg":3.5,"confidence":0.7}]}. Her girdi için tam bir öğe yaz; i girdideki sıra numarasıdır.`;

/** Bir grup ürün için AI ölçü tahmini. Geçersiz/uç değerler atılır (o ürün ağırlıkla ya da bilinmiyor kalır). */
export async function aiEstimateBatch(cfg: ActiveAiConfig, items: EstimateInput[], gen: typeof generateText = generateText): Promise<Map<string, AiDims>> {
  const user = JSON.stringify(items.map((p, i) => ({ i, ad: p.name.slice(0, 200), kategori: (p.category ?? "").slice(0, 120), marka: (p.brand ?? "").slice(0, 60), agirlikKg: pos(p.weight) ? p.weight : null })));
  const raw = await gen(cfg, SYSTEM, user, Math.min(8000, 300 + items.length * 70), { json: true, feature: "desi-estimate" });
  return parseAiDims(raw, items);
}

export function parseAiDims(raw: string, items: EstimateInput[]): Map<string, AiDims> {
  const out = new Map<string, AiDims>();
  let j: unknown;
  try { j = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "")); } catch { return out; }
  const list = (j as { items?: unknown })?.items;
  if (!Array.isArray(list)) return out;
  const cm = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0.5 && v <= 400 ? Math.round(v * 10) / 10 : null);
  for (const it of list) {
    const o = it as Record<string, unknown>;
    const idx = typeof o.i === "number" ? o.i : -1;
    const p = items[idx];
    if (!p || out.has(p.mscId)) continue;
    const en = cm(o.en), boy = cm(o.boy), yuk = cm(o.yukseklik);
    if (en == null || boy == null || yuk == null) continue;
    const w = typeof o.weightKg === "number" && Number.isFinite(o.weightKg) && o.weightKg > 0 && o.weightKg <= 2000 ? Math.round(o.weightKg * 1000) / 1000 : null;
    const c = typeof o.confidence === "number" && o.confidence >= 0 && o.confidence <= 1 ? Math.round(o.confidence * 100) / 100 : null;
    out.set(p.mscId, { en, boy, yukseklik: yuk, weight: w, confidence: c });
  }
  return out;
}
