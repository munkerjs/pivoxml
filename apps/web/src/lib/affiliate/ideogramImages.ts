// DIY proje yazısına Ideogram ile SIRALI adım görselleri üretir: önce 1. adım, sonra kalan adımlar + kapak 1. adımı stil referansı alır
// (aynı malzeme/ortam/ışık, aynı tohum). Ücret tenant'ın Ideogram hesabından; her görsel AI kullanım loguna ve paket AI kotasına yazılır.
// Tekrar-güvenli: AI görseli olan adım/kapak yeniden üretilmez, tek görsel hatası diğerlerini durdurmaz. Göreli import (worker).
import { createHash } from "node:crypto";
import sharp from "sharp";
import { countAiRequestsThisMonth, getAffiliateArticle, getImageProviderKeysForTenant, getTenantLimit, logAiUsage, saveAffiliateArticle } from "@velocity/db";
import { safeFetch } from "../safeFetch";
import { billedPrice } from "../ai/imagePricingServer";
import { loadImageBytes, saveStudioFile } from "../imageStudio/io";
import { ideogramPrompts, isArticleKind, normalizeArticleContent, type ArticleContent, type StockImage } from "./articles";

const ENDPOINT = "https://api.ideogram.ai/v1/ideogram-v3/generate";
const MODEL_ID = "ideogram:generate-v3";
export const IDEOGRAM_IMAGE_USD = 0.06;
const NEGATIVE = "text, letters, watermark, logo, brand name, packaging label, extra fingers, deformed hands, blurry";
const PARALLEL = 3;

export interface IdeogramResult { made: number; failed: number; content: ArticleContent | null; error?: string }

/** Üretilecek görsel sayısı (kapak + görseli AI olmayan adımlar). */
export const ideogramImagesNeeded = (c: Pick<ArticleContent, "hero" | "steps">) => (c.hero?.ai ? 0 : 1) + c.steps.filter((s) => !s.image?.ai).length;

async function generate(key: string, prompt: string, ratio: "4x3" | "2x3", seed: number, ref: Buffer | null): Promise<Buffer> {
  const fd = new FormData();
  fd.append("prompt", prompt);
  fd.append("negative_prompt", NEGATIVE);
  fd.append("aspect_ratio", ratio);
  fd.append("rendering_speed", "DEFAULT");
  // Ideogram stil referansıyla yalnız AUTO/GENERAL kabul eder (REALISTIC → 400).
  fd.append("style_type", ref ? "GENERAL" : "REALISTIC");
  fd.append("magic_prompt", "OFF");
  fd.append("num_images", "1");
  fd.append("seed", String(seed));
  if (ref) fd.append("style_reference_images", new Blob([new Uint8Array(ref)], { type: "image/jpeg" }), "reference.jpg");
  const res = await fetch(ENDPOINT, { method: "POST", headers: { "Api-Key": key }, body: fd, signal: AbortSignal.timeout(120_000) });
  if (res.status === 401 || res.status === 403) throw new Error("Ideogram anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 402) throw new Error("Ideogram hesabınızda bakiye yok.");
  if (res.status === 422) throw new Error("Ideogram güvenlik kontrolü isteği reddetti.");
  if (res.status === 429) throw new Error("Ideogram istek sınırı — biraz sonra tekrar deneyin.");
  if (!res.ok) throw new Error(`Ideogram üretimi başarısız (HTTP ${res.status}).`);
  const url = ((await res.json()) as { data?: { url?: string | null }[] }).data?.[0]?.url;
  if (!url || !/^https:\/\//.test(url)) throw new Error("Ideogram görsel döndürmedi.");
  // Sağlayıcı adresi süreli: görsel hemen indirilir.
  const img = await safeFetch(url, { signal: AbortSignal.timeout(45_000) });
  if (!img.ok) throw new Error("Üretilen görsel indirilemedi.");
  return sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 85 }).toBuffer();
}

export async function attachIdeogramImages(tenantId: string, articleId: string): Promise<IdeogramResult> {
  const fail = (error: string): IdeogramResult => ({ made: 0, failed: 0, content: null, error });
  const a = await getAffiliateArticle(tenantId, articleId);
  if (!a || !isArticleKind(a.kind)) return fail("İçerik bulunamadı.");
  const { ideogram } = await getImageProviderKeysForTenant(tenantId);
  if (!ideogram) return fail("Ideogram anahtarı tanımlı değil — Entegrasyonlar > AI Ürün Görselleri.");
  const content = normalizeArticleContent(a.data, a.kind, a.productIds, a.lang);
  const need = ideogramImagesNeeded(content);
  const limit = await getTenantLimit(tenantId, "maxAiRequestsPerMonth");
  if (limit != null && (await countAiRequestsThisMonth(tenantId)) + need > limit) return fail(`Aylık AI istek kotanız bu görseller için yetmiyor (${limit}).`);

  const prompts = ideogramPrompts(content);
  const seed = createHash("sha1").update(articleId).digest().readUInt32BE(0) % 2147483647;
  const billed = await billedPrice(MODEL_ID, IDEOGRAM_IMAGE_USD);
  let made = 0, failed = 0, lastError = "";
  const logUse = (ok: boolean) => logAiUsage({
    tenantId, userId: null, feature: "affiliate_image", provider: "ideogram", modelId: MODEL_ID, inputTokens: 0, inputUsdPer1m: 0,
    ...(ok ? { outputTokens: 1, outputUsdPer1m: IDEOGRAM_IMAGE_USD * 1_000_000, billedUsd: billed } : { status: "error" as const, outputTokens: 0, outputUsdPer1m: 0 }),
  }).catch(() => {});
  const one = async (prompt: string, ratio: "4x3" | "2x3", ref: Buffer | null): Promise<{ image: StockImage; bytes: Buffer } | null> => {
    try {
      const bytes = await generate(ideogram, prompt, ratio, seed, ref);
      const url = await saveStudioFile(tenantId, bytes, "jpg");
      await logUse(true);
      made++;
      return { image: { url, credit: "", creditUrl: "", ai: true }, bytes };
    } catch (e) {
      await logUse(false);
      failed++;
      lastError = (e as Error).message;
      return null;
    }
  };

  // Stil referansı: elde AI görseli yoksa önce 1. adım üretilir, gerisi ona benzer.
  let ref: Buffer | null = null;
  const firstAi = content.steps.find((s) => s.image?.ai)?.image;
  if (firstAi) ref = await sharp(await loadImageBytes(firstAi.url)).jpeg().toBuffer().catch(() => null);
  const queue: (() => Promise<void>)[] = [];
  content.steps.forEach((st, i) => {
    if (st.image?.ai) return;
    queue.push(async () => { const r = await one(prompts.steps[i], "4x3", ref); if (r) { st.image = r.image; ref ??= r.bytes; } });
  });
  if (!content.hero?.ai) queue.push(async () => { const r = await one(prompts.hero, "2x3", ref); if (r) content.hero = r.image; });
  if (!ref && queue.length) await queue.shift()!();
  for (let i = 0; i < queue.length; i += PARALLEL) await Promise.all(queue.slice(i, i + PARALLEL).map((f) => f()));

  if (made) {
    await saveAffiliateArticle(tenantId, {
      id: a.id, kind: a.kind, lang: a.lang, title: a.title, productIds: a.productIds, options: a.options,
      data: content as unknown as Record<string, unknown>, edited: a.edited,
    });
  }
  return { made, failed, content, ...(lastError ? { error: lastError } : {}) };
}
