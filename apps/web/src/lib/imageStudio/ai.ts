// AI ürün görseli üretimi (fal.ai / Ideogram). Ürünün kendi fotoğrafı düzenlenir; sonuç Görsel Stüdyosu motorundan
// geçer: ana görsel → beyaz zemin standardı (kırp + eşit doluluk + kesin px), alternatif → kesin px'e kırparak doldur.
// Sonuç /uploads/studio altına kaydedilir, geçmişe "ai" olarak düşer, maliyet AI kullanım loguna yazılır.
import { getImageProviderKeysForTenant, getCloudflareAiCreds, getTenantLimit, countAiRequestsThisMonth, logAiUsage, insertStudioImage, getActiveAiConfigForTenant, type MscRow } from "@velocity/db";
import { AI_MODELS, AI_TEMPLATES, ANGLE_DIRECTIONS, MAX_SET, buildAiPrompt, nearestRatio, type AiRole, type AiSetMode } from "./aiCatalog";
import { generateText } from "../ai/generate";
import { stripHtml } from "../siteFeeds/xml";
import { standardizeImage, fitExact, StudioSkip, type StudioResult } from "./process";
import { sanitizeStudio, type StudioSettings } from "./settings";
import { loadImageBytes, saveStudioFile, falRemoveBackground } from "./io";
import { safeFetch } from "../safeFetch";
import { billedPrice } from "../ai/imagePricingServer";

export interface AiGenerateInput {
  sourceUrl: string; role: AiRole; templateId: string; modelId: string;
  userPrompt?: string; referenceUrl?: string | null; settings: StudioSettings;
  /** Set üretiminde bu görselin odağı (özellik/senaryo/açı) — set üyeleri aynı stilde tutulur. */
  direction?: string; inSet?: boolean;
  /** Ürünün İngilizce görsel tarifi (yalnız-metin modeller + baskılı ürün; yoksa ad + kısa açıklama). */
  visual?: string;
  /** Baskılı ürün: kaynak görsel yalnız biçim referansı — arka plan/yazı/filigran kopyalanmaz (istem değişir). */
  printReference?: boolean;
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

/** Cloudflare Workers AI FLUX.1 schnell (yalnız metin → görsel, ücretsiz günlük kota). Yanıt {result:{image: base64}}. */
export async function callCloudflare(accountId: string, token: string, model: string, prompt: string): Promise<Buffer> {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: prompt.slice(0, 2048), steps: 8 }), signal: AbortSignal.timeout(120_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("Cloudflare token'ı geçersiz ya da “Workers AI” izni yok.");
  if (res.status === 429) throw new Error("Cloudflare günlük ücretsiz kotası doldu ya da istek sınırı — yarın (UTC gece yarısı) yenilenir.");
  const j = (await res.json().catch(() => null)) as { success?: boolean; result?: { image?: string }; errors?: { message?: string }[] } | null;
  if (!res.ok || !j?.result?.image) {
    const msg = j?.errors?.[0]?.message ?? "";
    if (/neuron|quota|limit|capacity/i.test(msg)) throw new Error("Cloudflare günlük ücretsiz kotası doldu — yarın yenilenir.");
    throw new Error(`Cloudflare görsel üretemedi${msg ? `: ${msg.slice(0, 160)}` : ` (HTTP ${res.status})`}.`);
  }
  return Buffer.from(j.result.image, "base64");
}

export async function generateAiProductImage(tid: string, userId: string | null, msc: Pick<MscRow, "id" | "name"> & { shortDescription?: string | null }, input: AiGenerateInput): Promise<AiGenerateOutput> {
  const model = AI_MODELS.find((m) => m.id === input.modelId);
  if (!model) throw new Error("Model bulunamadı.");
  const tpl = AI_TEMPLATES.find((t) => t.id === input.templateId);
  if (!tpl) throw new Error("Kalıp bulunamadı.");
  if (input.role === "main" && tpl.role !== "main") throw new Error("Ana görsel yalnız saf beyaz zemin kalıbıyla üretilebilir.");
  const s = sanitizeStudio(input.settings);

  const keys = await getImageProviderKeysForTenant(tid);
  const cf = model.provider === "cloudflare" ? await getCloudflareAiCreds(tid) : null;
  if (model.provider === "cloudflare" && !cf) throw new Error("Cloudflare bağlantısı yok — Entegrasyonlar > Ücretsiz Modeller > Cloudflare Workers AI (hesap kimliği + token).");
  const key = model.provider === "fal" ? keys.fal : model.provider === "ideogram" ? keys.ideogram : cf!.token;
  if (!key) throw new Error(`${model.provider === "fal" ? "fal.ai" : "Ideogram"} anahtarı tanımlı değil — Entegrasyonlar > AI Ürün Görselleri.`);
  // Aylık AI istek kotası (paket) — metin üretimiyle ortak.
  const limit = await getTenantLimit(tid, "maxAiRequestsPerMonth");
  if (limit != null && (await countAiRequestsThisMonth(tid)) >= limit) throw new Error(`Aylık AI istek kotanız doldu (${limit}).`);

  // Yalnız-metin model ürün fotoğrafını görmez → kaynak indirilmez (sourceUrl boş olabilir).
  const src = model.textOnly ? null : await loadImageBytes(input.sourceUrl);
  const ref = !model.textOnly && input.referenceUrl ? await loadImageBytes(input.referenceUrl) : null;
  const visual = (input.visual ?? "").trim() || (model.textOnly ? `"${msc.name.slice(0, 120)}"${msc.shortDescription ? ` — ${stripHtml(msc.shortDescription).slice(0, 300)}` : ""}` : "");
  const prompt = buildAiPrompt(tpl, { userPrompt: input.userPrompt, hasReference: !!ref && model.multiImage, productName: msc.name, provider: model.provider, direction: input.direction, inSet: input.inSet, visual, printReference: input.printReference });

  let raw: Buffer;
  try {
    raw = model.provider === "cloudflare"
      ? await callCloudflare(cf!.accountId, cf!.token, model.endpoint, prompt)
      : model.provider === "fal"
      ? await callFal(key, model.endpoint, model.multiImage, prompt, src!, model.multiImage ? ref : null, nearestRatio(s.width, s.height))
      : await callIdeogram(key, model.endpoint, prompt, src!, ref);
  } catch (e) {
    await logAiUsage({ tenantId: tid, userId, feature: "product_image", status: "error", provider: model.provider, modelId: model.id, inputTokens: 0, outputTokens: 0, inputUsdPer1m: 0, outputUsdPer1m: 0 }).catch(() => {});
    throw e;
  }
  // Maliyet: görsel başı fiyat → kullanım loguna (1 "çıktı birimi" × fiyat). Müşteriye yönetim fiyatı (billed) gösterilir.
  const billed = await billedPrice(model.id, model.priceUsd);
  await logAiUsage({ tenantId: tid, userId, feature: "product_image", provider: model.provider, modelId: model.id, inputTokens: 0, outputTokens: 1, inputUsdPer1m: 0, outputUsdPer1m: model.priceUsd * 1_000_000, billedUsd: billed }).catch(() => {});

  let result: StudioResult;
  if (input.role === "main") {
    try {
      result = await standardizeImage(raw, s, { removeBg: keys.fal ? (b) => falRemoveBackground(keys.fal!, b) : undefined });
    } catch (e) {
      if (e instanceof StudioSkip && e.code === "not_white") {
        if (model.free) result = await fitExact(raw, s); // ücretsiz model: zemin tam beyaz değilse kırparak doldur (kullanıcı görür, isterse tekrarlar)
        else throw new Error("Model beyaz zemin üretmedi ve arka plan silinemedi — tekrar deneyin ya da fal.ai anahtarı ekleyin.");
      } else throw e;
    }
  } else {
    result = await fitExact(raw, s);
  }
  const url = await saveStudioFile(tid, result.data, result.ext);
  const row = await insertStudioImage(tid, {
    mscId: msc.id, kind: "ai", sourceUrl: input.sourceUrl, url, width: result.width, height: result.height, bytes: result.bytesOut,
    settings: { ...s, role: input.role, template: tpl.id, userPrompt: input.userPrompt ?? "", reference: input.referenceUrl ?? null, direction: input.direction ?? null, prompt },
    provider: model.provider, model: model.id, costUsd: billed,
  });
  return { url, historyId: row.id, result, costUsd: billed, model: model.label, prompt };
}

/** Set planı: N görselin her biri için ayrı odak (İngilizce kısa sahne tarifi). Özellik/senaryo modunda ürün adı +
 *  açıklamasından AI (hesabın metin yönlendirmesi — ücretsiz modeller önce) çıkarır; yoksa genel tarifler. */
export async function planImageSet(tid: string, msc: Pick<MscRow, "name" | "shortDescription" | "longDescription" | "category">, mode: AiSetMode, count: number): Promise<string[]> {
  const n = Math.min(MAX_SET, Math.max(1, count));
  if (mode === "variations") return Array.from({ length: n }, (_, i) => (i === 0 ? "" : `an alternative composition (variation ${i + 1}) with a different arrangement and camera position`));
  if (mode === "angles") return ANGLE_DIRECTIONS.slice(0, n);
  const fallback = mode === "features"
    ? ["highlight its main function while in use", "show its size and scale next to familiar everyday objects", "a close-up emphasizing material quality and build details", "show what is included / its contents neatly arranged"]
    : ["being used at home", "being used in an office or workplace", "being used on the go / outdoors", "being used in a classroom or study setting"];
  const desc = stripHtml(`${msc.shortDescription ?? ""} ${msc.longDescription ?? ""}`).slice(0, 1500);
  const cfg = await getActiveAiConfigForTenant(tid).catch(() => null);
  if (!cfg) return fallback.slice(0, Math.min(n, fallback.length));
  try {
    // Üst sınır n; AI ürüne göre gerektiği kadar (daha az) planlar — sayı doldurmak için tekrar ETMEZ.
    const ask = mode === "features"
      ? `List the DISTINCT key features or benefits of this product that can be SHOWN visually, one per image. Return between 1 and ${n} items — only as many as are genuinely different and meaningful for this product; do NOT pad or repeat to reach ${n}.`
      : `List the DISTINCT realistic usage scenarios/environments for this product, one per image. Return between 1 and ${n} items — only as many as genuinely make sense for this product; do NOT pad or repeat to reach ${n}.`;
    const raw = await generateText({ ...cfg, tenantId: tid }, "You plan e-commerce product photo sets. Answer ONLY with JSON: {\"items\":[\"...\"]}. Each item is a short English scene direction (max 20 words) for a photographer. Never invent certifications, brands or text on the product.",
      `Product: ${msc.name}\nCategory: ${msc.category ?? ""}\nDescription: ${desc || "(none)"}\n\n${ask}`, 600, { feature: "product_image_plan", json: true });
    const j = JSON.parse(raw.replace(/^[^{]*/, "").replace(/[^}]*$/, "")) as { items?: unknown[] };
    const seen = new Set<string>();
    const items = (j.items ?? []).filter((x): x is string => typeof x === "string" && x.trim().length > 3)
      .map((x) => x.trim().slice(0, 200)).filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, n);
    return items.length ? items : fallback.slice(0, Math.min(n, fallback.length));
  } catch { return fallback.slice(0, Math.min(n, fallback.length)); }
}
