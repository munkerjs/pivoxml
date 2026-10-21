// AI ürün görseli üretimi (fal.ai / Ideogram). Ürünün kendi fotoğrafı düzenlenir; sonuç Görsel Stüdyosu motorundan
// geçer: ana görsel → beyaz zemin standardı (kırp + eşit doluluk + kesin px), alternatif → kesin px'e kırparak doldur.
// Sonuç /uploads/studio altına kaydedilir, geçmişe "ai" olarak düşer, maliyet AI kullanım loguna yazılır.
import { getImageProviderKeysForTenant, getTenantLimit, countAiRequestsThisMonth, logAiUsage, insertStudioImage, type MscRow } from "@velocity/db";
import { AI_MODELS, AI_TEMPLATES, buildAiPrompt, nearestRatio, type AiRole } from "./aiCatalog";
import { standardizeImage, fitExact, StudioSkip, type StudioResult } from "./process";
import { sanitizeStudio, type StudioSettings } from "./settings";
import { loadImageBytes, saveStudioFile, falRemoveBackground } from "./io";
import { safeFetch } from "../safeFetch";

export interface AiGenerateInput {
  sourceUrl: string; role: AiRole; templateId: string; modelId: string;
  userPrompt?: string; referenceUrl?: string | null; settings: StudioSettings;
}
export interface AiGenerateOutput { url: string; historyId: string; result: StudioResult; costUsd: number; model: string; prompt: string }

const mimeOf = (b: Buffer) => (b[0] === 0x89 ? "image/png" : b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "image/jpeg");
const dataUri = (b: Buffer) => `data:${mimeOf(b)};base64,${b.toString("base64")}`;

async function decodeResultUrl(u: string): Promise<Buffer> {
  if (u.startsWith("data:")) return Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
  if (!/^https:\/\//.test(u)) throw new Error("Sağlayıcı sonuç döndürmedi.");
  const r = await safeFetch(u, { signal: AbortSignal.timeout(45_000) });
  if (!r.ok) throw new Error("Üretilen görsel indirilemedi.");
  return Buffer.from(await r.arrayBuffer());
}

async function callFal(key: string, endpoint: string, multi: boolean, prompt: string, src: Buffer, ref: Buffer | null, ratio: string): Promise<Buffer> {
  const body: Record<string, unknown> = multi
    ? { prompt, image_urls: [dataUri(src), ...(ref ? [dataUri(ref)] : [])], num_images: 1, aspect_ratio: ratio, output_format: "png", sync_mode: true }
    : { prompt, image_url: dataUri(src), num_images: 1, aspect_ratio: ratio, output_format: "png", sync_mode: true, guidance_scale: 3.5 };
  const res = await fetch(`https://fal.run/${endpoint}`, {
    method: "POST", headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 402) throw new Error("fal.ai bakiyesi yetersiz.");
  if (res.status === 422) throw new Error(`fal.ai isteği reddetti: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  if (!res.ok) throw new Error(`fal.ai üretimi başarısız (HTTP ${res.status}).`);
  const j = (await res.json()) as { images?: { url?: string }[] };
  const u = j.images?.[0]?.url;
  if (!u) throw new Error("fal.ai görsel döndürmedi (güvenlik filtresi olabilir).");
  return decodeResultUrl(u);
}

async function callIdeogram(key: string, endpoint: string, prompt: string, src: Buffer, ref: Buffer | null): Promise<Buffer> {
  const fd = new FormData();
  fd.append("image", new Blob([new Uint8Array(src)], { type: mimeOf(src) }), `product.${mimeOf(src).split("/")[1]}`);
  fd.append("prompt", prompt);
  fd.append("rendering_speed", "DEFAULT");
  fd.append("magic_prompt", "OFF");
  fd.append("num_images", "1");
  if (ref) fd.append("style_reference_images", new Blob([new Uint8Array(ref)], { type: mimeOf(ref) }), `reference.${mimeOf(ref).split("/")[1]}`);
  const res = await fetch(endpoint, { method: "POST", headers: { "Api-Key": key }, body: fd, signal: AbortSignal.timeout(180_000) });
  if (res.status === 401 || res.status === 403) throw new Error("Ideogram anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 422) throw new Error("Ideogram güvenlik kontrolü isteği reddetti.");
  if (res.status === 429) throw new Error("Ideogram istek sınırı — biraz sonra tekrar deneyin.");
  if (!res.ok) throw new Error(`Ideogram üretimi başarısız (HTTP ${res.status}).`);
  const j = (await res.json()) as { data?: { url?: string | null; is_image_safe?: boolean }[] };
  const d = j.data?.[0];
  if (!d?.url) throw new Error(d?.is_image_safe === false ? "Ideogram sonucu güvenlik filtresine takıldı." : "Ideogram görsel döndürmedi.");
  return decodeResultUrl(d.url);
}

export async function generateAiProductImage(tid: string, userId: string | null, msc: Pick<MscRow, "id" | "name">, input: AiGenerateInput): Promise<AiGenerateOutput> {
  const model = AI_MODELS.find((m) => m.id === input.modelId);
  if (!model) throw new Error("Model bulunamadı.");
  const tpl = AI_TEMPLATES.find((t) => t.id === input.templateId);
  if (!tpl) throw new Error("Kalıp bulunamadı.");
  if (input.role === "main" && tpl.role !== "main") throw new Error("Ana görsel yalnız saf beyaz zemin kalıbıyla üretilebilir.");
  const s = sanitizeStudio(input.settings);

  const keys = await getImageProviderKeysForTenant(tid);
  const key = model.provider === "fal" ? keys.fal : keys.ideogram;
  if (!key) throw new Error(`${model.provider === "fal" ? "fal.ai" : "Ideogram"} anahtarı tanımlı değil — Entegrasyonlar > AI Ürün Görselleri.`);
  // Aylık AI istek kotası (paket) — metin üretimiyle ortak.
  const limit = await getTenantLimit(tid, "maxAiRequestsPerMonth");
  if (limit != null && (await countAiRequestsThisMonth(tid)) >= limit) throw new Error(`Aylık AI istek kotanız doldu (${limit}).`);

  const src = await loadImageBytes(input.sourceUrl);
  const ref = input.referenceUrl ? await loadImageBytes(input.referenceUrl) : null;
  const prompt = buildAiPrompt(tpl, { userPrompt: input.userPrompt, hasReference: !!ref && model.multiImage, productName: msc.name, provider: model.provider });

  let raw: Buffer;
  try {
    raw = model.provider === "fal"
      ? await callFal(key, model.endpoint, model.multiImage, prompt, src, model.multiImage ? ref : null, nearestRatio(s.width, s.height))
      : await callIdeogram(key, model.endpoint, prompt, src, ref);
  } catch (e) {
    await logAiUsage({ tenantId: tid, userId, feature: "product_image", status: "error", provider: model.provider, modelId: model.id, inputTokens: 0, outputTokens: 0, inputUsdPer1m: 0, outputUsdPer1m: 0 }).catch(() => {});
    throw e;
  }
  // Maliyet: görsel başı fiyat → kullanım loguna (1 "çıktı birimi" × fiyat).
  await logAiUsage({ tenantId: tid, userId, feature: "product_image", provider: model.provider, modelId: model.id, inputTokens: 0, outputTokens: 1, inputUsdPer1m: 0, outputUsdPer1m: model.priceUsd * 1_000_000 }).catch(() => {});

  let result: StudioResult;
  if (input.role === "main") {
    try {
      result = await standardizeImage(raw, s, { removeBg: keys.fal ? (b) => falRemoveBackground(keys.fal!, b) : undefined });
    } catch (e) {
      if (e instanceof StudioSkip && e.code === "not_white") throw new Error("Model beyaz zemin üretmedi ve arka plan silinemedi — tekrar deneyin ya da fal.ai anahtarı ekleyin.");
      throw e;
    }
  } else {
    result = await fitExact(raw, s);
  }
  const url = await saveStudioFile(tid, result.data, result.ext);
  const row = await insertStudioImage(tid, {
    mscId: msc.id, kind: "ai", sourceUrl: input.sourceUrl, url, width: result.width, height: result.height, bytes: result.bytesOut,
    settings: { ...s, role: input.role, template: tpl.id, userPrompt: input.userPrompt ?? "", reference: input.referenceUrl ?? null, prompt },
    provider: model.provider, model: model.id, costUsd: model.priceUsd,
  });
  return { url, historyId: row.id, result, costUsd: model.priceUsd, model: model.label, prompt };
}
