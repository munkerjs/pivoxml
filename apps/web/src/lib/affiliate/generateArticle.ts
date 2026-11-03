// Çok ürünlü affiliate içeriği üretimi (ağ): ürün verilerini toplar → istem (articles.ts, SAF) → tenant AI → doğrula/temizle →
// affiliate_articles'a kaydeder. Kota/maliyet generateText'te (maxAiRequestsPerMonth, AI kullanım logu; feature "affiliate-content").
// Teklif ürünleri (başka ürünün platform düğmesi) içerik kaynağı olamaz → ana ürün seçilmeli. Worker'dan da çağrılabilsin diye göreli import.
import { getAffiliateProduct, getActiveAiConfigForTenant, getAffiliateArticle, saveAffiliateArticle } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { type ContentSource } from "./content";
import {
  articlePrompt, normalizeArticleContent, articleContentUsable, NEW_CONTENT_TYPES, isContentLang,
  type ArticleKind, type ArticleOptions,
} from "./articles";

export interface GenerateArticleResult { ok: boolean; id?: string; error?: string; needsForce?: boolean }

const MAX_TOKENS: Record<string, number> = { short: 7000, normal: 10000, long: 14000 };

export async function generateAffiliateArticle(tenantId: string, input: {
  id?: string; kind: ArticleKind; lang: string; productIds: string[]; options: ArticleOptions; force?: boolean;
}): Promise<GenerateArticleResult> {
  const type = NEW_CONTENT_TYPES.find((t) => t.key === input.kind);
  if (!type || !type.multi) return { ok: false, error: "Geçersiz içerik türü." };
  if (!isContentLang(input.lang)) return { ok: false, error: "Geçersiz dil." };
  const ids = [...new Set(input.productIds)];
  if (ids.length < type.min || ids.length > type.max) return { ok: false, error: `${type.label} için ${type.min}–${type.max} ürün seçin.` };
  if (input.id && !input.force) {
    const cur = await getAffiliateArticle(tenantId, input.id);
    if (cur?.edited) return { ok: false, needsForce: true, error: "Bu içeriği elle düzenlediniz; yeniden üretmek düzenlemelerinizi siler." };
  }
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return { ok: false, error: "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın." };
  const sources: ContentSource[] = [];
  for (const id of ids) {
    const d = await getAffiliateProduct(tenantId, id);
    if (!d) return { ok: false, error: "Seçili ürünlerden biri bulunamadı." };
    if (!d.product.title) return { ok: false, error: `${d.product.externalId}: ürün bilgisi henüz toplanmadı.` };
    if (d.product.primaryId) return { ok: false, error: `“${d.product.title.slice(0, 60)}” başka bir ürünün teklifi; içerik için ana ürünü seçin.` };
    sources.push({ product: d.product, brandName: d.brandName, reviews: d.reviews });
  }
  const options: ArticleOptions = { ...input.options, year: input.options.year ?? new Date().getFullYear() };
  const prompt = articlePrompt(input.kind, sources, input.lang, options);
  let text: string;
  try {
    text = await generateText({ ...cfg, tenantId }, prompt.system, prompt.user, MAX_TOKENS[options.length ?? "normal"], { feature: "affiliate-content", json: true });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi; tekrar deneyin." }; }
  const data = normalizeArticleContent(raw, input.kind, ids, input.lang);
  const bad = articleContentUsable(data, input.kind, ids.length);
  if (bad) return { ok: false, error: `AI içeriği eksik üretti (${bad}); tekrar deneyin.` };
  const saved = await saveAffiliateArticle(tenantId, {
    id: input.id, kind: input.kind, lang: input.lang, title: data.title, productIds: ids,
    options: options as Record<string, unknown>, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false,
  });
  return { ok: true, id: saved.id };
}
