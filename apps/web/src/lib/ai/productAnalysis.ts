import type { ActiveAiConfig, AnalysisResult } from "@velocity/db";
import { generateText, extractJson } from "./generate";

export interface AnalyzeInput {
  name: string; brand?: string | null; category?: string | null; description?: string | null; sku?: string | null;
}

const SYSTEM = `Sen kıdemli bir Türkiye e-ticaret pazar analisti ve dijital pazarlama stratejistisin.
Sana verilen ürünü değerlendirip GENİŞ bir sektör/pazar analizi üretirsin. Bilgin kadar gerçekçi ol; uydurma rakam verme,
tahminleri "tahmin/eğilim" olarak ifade et. Yanıtı SADECE geçerli JSON olarak, aşağıdaki şemayla, TÜRKÇE üret:

{
  "summary": "2-3 cümlelik genel değerlendirme",
  "keywords": ["SEO/içerik anahtar kelimeleri (10-20 adet)"],
  "trends": ["ürün/kategoriye dair güncel ve öngörülen trendler (madde madde)"],
  "marketing": ["ürün nasıl pazarlanmalı — kanal, mesaj, hedef kitle önerileri (madde madde)"],
  "contentHierarchy": ["ürün sayfası için önerilen içerik hiyerarşisi/başlık akışı (sırayla)"],
  "seo": ["klasik arama motoru (Google) SEO önerileri: h2/h3 başlık yapısı, hedef anahtar kelimelerle uyumlu outline, meta başlık/açıklama, iç bağlantı, şema (schema.org) işaretlemesi — EN AZ 5 SOMUT madde"],
  "geo": ["üretken motor optimizasyonu (GEO): yapay zeka asistanlarının (ChatGPT/Claude/Gemini) bu ürünü ÖNERMESİ için gereken teknik detay/yapılandırılmış bilgi önerileri (malzeme, ölçü, kapasite, uyumluluk, kullanım senaryosu, soru-cevap kalıpları) — EN AZ 5 SOMUT madde"],
  "humanizer": ["doğal/insansı açıklama için ton, cümle kalıbı, kaçınılacak AI klişeleri, örnek açılış cümleleri — EN AZ 5 SOMUT madde"],
  "salesForecast": [{"period": "yıl veya dönem", "note": "o döneme dair satış eğilimi tahmini"}],
  "stockMonths": ["stok yığmanın mantıklı olduğu aylar (ör. Kasım, Aralık)"],
  "marketingMonths": ["dijital pazarlama/reklam yoğunlaştırılacak aylar"],
  "sector": "ürünün bulunduğu sektörün geniş analizi (1-2 paragraf)"
}

Kurallar: TÜM alanları doldur; hiçbir dizi BOŞ kalmasın. Özellikle "seo", "geo" ve "humanizer" alanlarını mutlaka en az 5'er somut maddeyle doldur — bunları boş bırakmak veya "yok" yazmak yasak. Kod bloğu/markdown kullanma, yalnız ham JSON döndür.`;

// AI bazen dizi elemanlarını obje döndürür (ör. {baslik, aciklama}); String(obj) → "[object Object]".
// Bunu önlemek için objeleri okunur metne çeviririz: string alanlar " — " ile birleşir.
const toStr = (x: unknown): string => {
  if (x == null) return "";
  if (typeof x === "string") return x.trim();
  if (typeof x === "number" || typeof x === "boolean") return String(x);
  if (Array.isArray(x)) return x.map(toStr).filter(Boolean).join(" · ");
  if (typeof x === "object") return Object.values(x as Record<string, unknown>).map(toStr).filter(Boolean).join(" — ");
  return "";
};
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(toStr).filter(Boolean) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Ürünü AI ile analiz eder ve yapılandırılmış sonucu döndürür. */
export async function runProductAnalysis(cfg: ActiveAiConfig, p: AnalyzeInput, opts?: { freeOnly?: boolean }): Promise<AnalysisResult> {
  const user = [
    `Ürün adı: ${p.name}`,
    p.brand ? `Marka: ${p.brand}` : "",
    p.category ? `Kategori: ${p.category}` : "",
    p.sku ? `SKU: ${p.sku}` : "",
    p.description ? `Açıklama: ${p.description.replace(/<[^>]+>/g, " ").slice(0, 1200)}` : "",
    "",
    "Bu ürün için yukarıdaki şemaya uygun kapsamlı analizi üret.",
  ].filter(Boolean).join("\n");

  const raw = await generateText(cfg, SYSTEM, user, 4000, { feature: "product-analysis", freeOnly: opts?.freeOnly });
  const r = extractJson<Partial<AnalysisResult>>(raw);
  const forecast = Array.isArray(r.salesForecast)
    ? r.salesForecast.map((x) => ({ period: str((x as { period?: unknown })?.period), note: str((x as { note?: unknown })?.note) })).filter((x) => x.period || x.note)
    : [];
  return {
    summary: str(r.summary),
    keywords: arr(r.keywords),
    trends: arr(r.trends),
    marketing: arr(r.marketing),
    contentHierarchy: arr(r.contentHierarchy),
    seo: arr(r.seo),
    geo: arr(r.geo),
    humanizer: arr(r.humanizer),
    salesForecast: forecast,
    stockMonths: arr(r.stockMonths),
    marketingMonths: arr(r.marketingMonths),
    sector: str(r.sector),
  };
}
