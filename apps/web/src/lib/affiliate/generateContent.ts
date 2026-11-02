// Affiliate AI içerik üretimi (ağ): kaynak veriyi toplar → istem → tenant AI modeli → doğrula/temizle → kaydet.
// Kota/maliyet generateText'te (maxAiRequestsPerMonth, AI kullanım logu). Worker'dan da çağrılabilsin diye göreli import.
import { getAffiliateProduct, getAffiliateSettings, getActiveAiConfigForTenant, saveAffiliateContent, getAffiliateContent, type AffiliateContentKind } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { buildAmazonAffiliateUrl } from "./amazon";
import {
  pagePrompt, youtubePrompt, normalizePageContent, normalizeYoutubeContent, pageContentUsable, disclosureFor, type ContentSource,
} from "./content";

export interface GenerateResult { ok: boolean; error?: string; needsForce?: boolean }

export async function generateAffiliateContent(tenantId: string, productId: string, lang: string, kind: AffiliateContentKind, opts: { force?: boolean } = {}): Promise<GenerateResult> {
  const [detail, settings, cfg] = await Promise.all([getAffiliateProduct(tenantId, productId), getAffiliateSettings(tenantId), getActiveAiConfigForTenant(tenantId)]);
  if (!detail) return { ok: false, error: "Ürün bulunamadı." };
  if (!detail.product.title) return { ok: false, error: "Ürün bilgisi henüz toplanmadı." };
  if (!cfg) return { ok: false, error: "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın." };
  if (!opts.force) {
    const cur = await getAffiliateContent(tenantId, productId, lang, kind);
    if (cur?.edited) return { ok: false, needsForce: true, error: "Bu içeriği elle düzenlediniz; yeniden üretmek düzenlemelerinizi siler." };
  }
  const src: ContentSource = { product: detail.product, brandName: detail.brandName, reviews: detail.reviews };
  const tag = detail.platform?.trackingTag || settings.amazonTag;
  const prompt = kind === "page"
    ? pagePrompt(src, lang)
    : youtubePrompt(src, lang, buildAmazonAffiliateUrl({ domain: detail.product.marketplace, asin: detail.product.externalId }, tag), disclosureFor(lang));
  let text: string;
  try {
    text = await generateText({ ...cfg, tenantId }, prompt.system, prompt.user, kind === "page" ? 7000 : 5000, { feature: "affiliate-content", json: true });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi; tekrar deneyin." }; }
  if (kind === "page") {
    const data = normalizePageContent(raw);
    if (!pageContentUsable(data)) return { ok: false, error: "AI içeriği eksik üretti (inceleme ya da artılar boş); tekrar deneyin." };
    await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
  } else {
    const data = normalizeYoutubeContent(raw);
    if (!data.title || !data.script.length) return { ok: false, error: "AI video paketini eksik üretti; tekrar deneyin." };
    await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
  }
  return { ok: true };
}
