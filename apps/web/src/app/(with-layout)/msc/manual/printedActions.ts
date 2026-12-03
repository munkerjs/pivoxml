"use server";
// "Baskılı ürün ekle": 3D model linki → sayfa okuma (engelde kullanıcı HTML yükler) → AI Türkçe içerik + kategori
// önerisi → maliyet/satış fiyatı → manuel MSC kartı → AI görseller (kaynak görsel YALNIZ referans; karta gitmez).
import { getActiveAiConfigForTenant, listAllCatalog, addCatalogItem, setMscPrintSource, createMasterStockCard, getMasterStockCard, updateMasterStockCard, countMscCards, getStudioDefaults, getTenantAiSettings, getCloudflareAiCreds } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { fetchPrintPage, analyzePrintedPage, detectPrintSource, parsePrintPage, type PrintedImport } from "@/lib/printedProducts/analyze";
import { isBotWall, type PrintVideo } from "@/lib/printedProducts/parse";
import { loadImageBytes, saveStudioFile } from "@/lib/imageStudio/io";
import { normalizeMscVideos, parseYouTube } from "@/lib/msc/videos";
import type { MscVideo } from "@velocity/db";
import { safeFetch } from "@/lib/safeFetch";
import sharp from "sharp";
import { createWriteStream } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { classifyLicense, type CommercialUse } from "@/lib/printedProducts/license";
import { printedMargin } from "@/lib/printedProducts/pricing";
import { cleanHtml, slugifyTr, PRINTED_EDIT_SYSTEM, buildPrintedEditPrompt, normalizePrintedEdit, type PrintedEditField } from "@/lib/printedProducts/ai";
import { generateAiProductImage } from "@/lib/imageStudio/ai";
import { AI_MODELS, AI_TEMPLATES } from "@/lib/imageStudio/aiCatalog";
import { sanitizeStudio } from "@/lib/imageStudio/process";
import { AiFreeExhaustedError, generateText, extractJson } from "@/lib/ai/generate";

export type PrintedAnalyzeResult = { ok: boolean; blocked?: boolean; error?: string; data?: PrintedImport };

async function analyzeHtml(tid: string, url: string, html: string, note?: string): Promise<PrintedAnalyzeResult> {
  const source = detectPrintSource(url);
  if (!source) return { ok: false, error: "Geçerli bir link girin (https://…)." };
  const page = parsePrintPage(html, source.url);
  if (!page.title) return { ok: false, error: "Sayfada model bilgisi bulunamadı. Model sayfasının kendisini (liste/arama sayfası değil) kullanın." };
  const catalog = await listAllCatalog(tid);
  try {
    const analysis = await analyzePrintedPage(tid, source, page, catalog.categoryOptions, note);
    return { ok: true, data: { source, page, analysis } };
  } catch (e) {
    if (e instanceof AiFreeExhaustedError) return { ok: false, error: e.message };
    return { ok: false, error: "AI analizi yapılamadı: " + (e as Error).message.slice(0, 200) };
  }
}

/** Linki okur + analiz eder. Site engellerse blocked=true → arayüz HTML yükleme ister (bot koruması AŞILMAZ). */
export async function analyzePrintedLink(url: string, note?: string): Promise<PrintedAnalyzeResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const source = detectPrintSource(String(url ?? ""));
  if (!source) return { ok: false, error: "Geçerli bir link girin (https://…)." };
  const got = await fetchPrintPage(source.url);
  if (got.blocked) return { ok: false, blocked: true, error: got.error };
  if (!got.html) return { ok: false, error: got.error ?? "Sayfa okunamadı." };
  return analyzeHtml(tid, source.url, got.html, note);
}

/** "PivoXML'e gönder" yer iminin kullanıcının tarayıcısından aktardığı sayfa ile analiz (site sunucu okumasını engellediğinde). */
// Tek NESNE argüman ŞART: React sunucu eylemi argümanları dizi olarak çözer ve dizideki düz metinlerin toplam
// uzunluğunu 1 milyon karakterle sınırlar ("Maximum array nesting exceeded"); nesne alanındaki metin bu sayıma girmez.
export async function analyzePrintedHtml(input: { url: string; html: string; note?: string }): Promise<PrintedAnalyzeResult> {
  const { url, html, note } = input ?? ({} as { url: string; html: string; note?: string });
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const h = String(html ?? "");
  if (h.length < 200) return { ok: false, error: "Sayfadan içerik gelmedi; sayfa tamamen yüklendikten sonra yer imine yeniden tıklayın." };
  if (isBotWall(h)) return { ok: false, error: "Sayfa henüz robot doğrulamasında. Tarayıcınızda doğrulama bitip model sayfası açılınca yer imine yeniden tıklayın." };
  return analyzeHtml(tid, url, h.slice(0, 8_000_000), note);
}

/** "AI ile Düzenle": kısa/uzun açıklamayı talimata göre yeniden yazar (tek nesne argüman — bkz. analyzePrintedHtml). */
export async function rewritePrintedText(input: { field: PrintedEditField; html: string; instruction: string; name?: string }): Promise<{ ok: boolean; html?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const field: PrintedEditField = input?.field === "short" ? "short" : "long";
  const instruction = String(input?.instruction ?? "").trim();
  if (!instruction) return { ok: false, error: "Ne yapılacağını yazın ya da hazır bir seçenek seçin." };
  try {
    const cfg = await getActiveAiConfigForTenant(tid);
    if (!cfg) return { ok: false, error: "Aktif AI modeli/anahtarı tanımlı değil. Araçlar → Entegrasyonlar." };
    const raw = await generateText({ ...cfg, tenantId: tid }, PRINTED_EDIT_SYSTEM,
      buildPrintedEditPrompt({ field, html: String(input.html ?? ""), instruction, name: input.name ? String(input.name) : undefined }),
      field === "short" ? 900 : 3200, { feature: "product-content", json: true });
    const html = normalizePrintedEdit(extractJson<unknown>(raw), field);
    if (!html) return { ok: false, error: "AI boş yanıt döndü; yeniden deneyin." };
    return { ok: true, html };
  } catch (e) {
    return { ok: false, error: e instanceof AiFreeExhaustedError ? "Ücretsiz AI kotası doldu; biraz sonra yeniden deneyin." : (e as Error).message || "AI yanıt veremedi." };
  }
}

export interface PrintedCardInput {
  name: string; shortDescription: string; longDescription: string;
  metaTitle: string; metaDescription: string; metaKeywords: string[]; sefUrl: string;
  /** Mevcut kategori değeri ya da açılacak yeni yol (kökten yaprağa). */
  categoryValue?: string; newCategoryPath?: string[];
  brand?: string; unit?: string; sku?: string;
  cost: number; salePrice: number; vatRate: number; stock: number;
  en?: number | null; boy?: number | null; yukseklik?: number | null;
  /** Kaynak lisans (sunucuda yeniden sınıflandırılır) + kullanıcının “riskini anladım” onayı. */
  licenseRaw: string; licenseAck: boolean;
  /** Kaynak model sayfası + tasarımcı (kartta print_source olarak saklanır; siteye gitmez). */
  sourceUrl?: string; designer?: string;
}

/** Kartı açar. Lisans ticari kullanıma açık değilse (yasak/bilinmiyor) kullanıcının açık onayı ŞART. */
export async function createPrintedMsc(input: PrintedCardInput): Promise<{ ok: boolean; id?: string; error?: string; commercial?: CommercialUse }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = String(input.name ?? "").trim().slice(0, 200);
  if (!name) return { ok: false, error: "Ürün adı zorunlu." };
  const lic = classifyLicense(input.licenseRaw);
  if (lic.commercial !== "allowed" && !input.licenseAck) return { ok: false, commercial: lic.commercial, error: "Model lisansı ticari kullanıma açık görünmüyor. Kartı açmak için uyarıyı onaylamanız gerekir." };
  const vat = Number(input.vatRate);
  const price = printedMargin(Number(input.cost), Number(input.salePrice), vat);
  if (!price.ok) return { ok: false, error: price.error };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı");
  if (lim) return { ok: false, error: lim };

  // Kategori: mevcut değer ya da yeni yol (her düzey ekle/var olanı kullan — addCatalogItem tekilleştirir).
  let category: string | null = String(input.categoryValue ?? "").trim() || null;
  const path = (input.newCategoryPath ?? []).map((p) => String(p).trim().slice(0, 60)).filter(Boolean).slice(0, 3);
  if (!category && path.length) {
    let parent: string | null = null;
    for (const part of path) { const r = await addCatalogItem(tid, "category", part, parent); parent = r.id; category = r.value; }
  }
  const dim = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1000 ? String(Math.round(n * 100) / 100) : null; };
  try {
    const { id } = await createMasterStockCard(tid, {
      name, sku: String(input.sku ?? "").trim() || null,
      brand: String(input.brand ?? "").trim() || null, category, unit: String(input.unit ?? "").trim() || null,
      shortDescription: cleanHtml(String(input.shortDescription ?? "")).slice(0, 4000) || null,
      longDescription: cleanHtml(String(input.longDescription ?? "")).slice(0, 20000) || null,
      metaTitle: String(input.metaTitle ?? "").trim().slice(0, 70) || null,
      metaDescription: String(input.metaDescription ?? "").trim().slice(0, 170) || null,
      metaKeywords: (Array.isArray(input.metaKeywords) ? input.metaKeywords : []).map((k) => String(k).trim().slice(0, 60)).filter(Boolean).slice(0, 12),
      sefUrl: slugifyTr(String(input.sefUrl ?? "") || name) || null,
      listPrice: String(Number(input.cost)), marginType: "fixed", marginValue: String(price.marginValue), vatRate: String(vat),
      costCurrency: "TRY", saleCurrency: "TRY", fxRate: "1", published: false,
      stock: Number.isFinite(input.stock) && input.stock >= 0 ? Math.floor(input.stock) : 0,
      en: dim(input.en), boy: dim(input.boy), yukseklik: dim(input.yukseklik),
      aiFilledAt: new Date(),
    });
    const src = detectPrintSource(String(input.sourceUrl ?? ""));
    await setMscPrintSource(tid, id, {
      url: src?.url ?? "", site: src?.site ?? "other", license: lic.label, commercial: lic.commercial,
      designer: String(input.designer ?? "").slice(0, 80) || undefined, licenseAck: lic.commercial !== "allowed" ? true : undefined, at: new Date().toISOString(),
    });
    return { ok: true, id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Karta AI görseli üretir. referenceUrl = kaynak sitedeki görsel (yalnız biçim referansı; karta KONMAZ).
 *  Yalnız-metin (ücretsiz) modelde referans kullanılmaz, visual tarifi çizilir. Sonuç Görsel Stüdyosu geçmişine düşer. */
export async function generatePrintedImage(mscId: string, input: { modelId: string; templateId: string; role: "main" | "alt"; referenceUrl?: string | null; visual?: string; direction?: string }): Promise<{ ok: boolean; url?: string; error?: string; costUsd?: number }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  const model = AI_MODELS.find((m) => m.id === input.modelId);
  if (!model) return { ok: false, error: "Model bulunamadı." };
  if (!AI_TEMPLATES.some((t) => t.id === input.templateId)) return { ok: false, error: "Kalıp bulunamadı." };
  // Referans: kaynak sitedeki görsel (https) ya da kullanıcının kendi yüklediği ekran görüntüsü (/uploads/msc/…).
  const ref = typeof input.referenceUrl === "string" && (/^https:\/\//i.test(input.referenceUrl) || (input.referenceUrl.startsWith("/uploads/") && !input.referenceUrl.includes(".."))) ? input.referenceUrl : null;
  if (!model.textOnly && !ref) return { ok: false, error: "Bu model bir referans görsel ister; ücretsiz (yalnız tarif) modeli seçin ya da referans görsel seçin." };
  if (!model.textOnly && model.provider === "ideogram") return { ok: false, error: "Ideogram yalnız arka planı değiştirir (kaynak görsel karta kopyalanmış olurdu). Nano Banana ya da ücretsiz modeli seçin." };
  try {
    const defs = sanitizeStudio((await getStudioDefaults(tid)) as never);
    const r = await generateAiProductImage(tid, await currentUserId().catch(() => null), card, {
      sourceUrl: ref ?? "", role: input.role === "main" ? "main" : "alt", templateId: input.templateId, modelId: model.id,
      settings: defs, visual: String(input.visual ?? "").slice(0, 800), direction: String(input.direction ?? "").slice(0, 300), printReference: true,
    });
    return { ok: true, url: r.url, costUsd: r.costUsd };
  } catch (e) {
    const msg = (e as Error).message;
    // Site görsel sunucusu da sunucu isteklerini engelleyebilir → kullanıcıya kendi referansını yüklemesini söyle.
    if (ref?.startsWith("https://") && /Görsel indirilemedi|abort|timeout|fetch failed/i.test(msg)) return { ok: false, error: "Kaynak sitenin görseli sunucumuza verilmedi (site engelliyor). “Referans görsel yükle” ile modelin ekran görüntüsünü yükleyin ya da ücretsiz (tarif) modeli seçin." };
    return { ok: false, error: msg.slice(0, 300) };
  }
}

/** Seçilen AI görsellerini karta yazar (yalnız bu hesabın /uploads/studio dosyaları — kaynak site görseli YAZILAMAZ). */
export async function applyPrintedImages(mscId: string, urls: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  const prefix = `/uploads/studio/${tid}/`;
  const clean = (Array.isArray(urls) ? urls : []).filter((u) => typeof u === "string" && u.startsWith(prefix) && !u.includes("..")).slice(0, 12);
  if (!clean.length) return { ok: false, error: "Uygulanacak görsel yok." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  await updateMasterStockCard(tid, mscId, { images: Array.from(new Set([...clean, ...(card.images ?? [])])) });
  return { ok: true };
}

/** Arayüz için: kullanılabilir görsel modelleri (anahtar/bağlantı durumu ile). */
export async function printedImageOptions(): Promise<{ models: { id: string; label: string; note: string; free: boolean; textOnly: boolean; ready: boolean; priceUsd: number }[] }> {
  const tid = await currentTenantId();
  if (!tid) return { models: [] };
  const [ai, cf] = await Promise.all([getTenantAiSettings(tid), getCloudflareAiCreds(tid).catch(() => null)]);
  return {
    models: AI_MODELS.filter((m) => m.provider !== "ideogram").map((m) => ({
      id: m.id, label: m.label, note: m.note, free: !!m.free, textOnly: !!m.textOnly, priceUsd: m.priceUsd,
      ready: m.provider === "fal" ? ai.falKeySet : m.provider === "cloudflare" ? !!cf : false,
    })),
  };
}

const SOURCE_VIDEO_MAX = 300 * 1024 * 1024;

/** Kaynak sitedeki mp4/webm → public/uploads/videos/v-<hex>.<uzantı> (SSRF-güvenli, akışla, en çok 300 MB). */
async function downloadSourceVideo(url: string): Promise<MscVideo> {
  const res = await safeFetch(url, { signal: AbortSignal.timeout(180_000), headers: { "User-Agent": "Mozilla/5.0 (PivoXML)", Accept: "video/mp4,video/webm,*/*" } });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  const ext = type.includes("webm") || (!type.includes("mp4") && /\.webm(\?|$)/i.test(url)) ? "webm" : "mp4";
  if (type && !/video\/(mp4|webm)|octet-stream/.test(type)) throw new Error("video dosyası değil");
  if (Number(res.headers.get("content-length") ?? 0) > SOURCE_VIDEO_MAX) throw new Error("300 MB'den büyük");
  const dir = path.join(process.cwd(), "public", "uploads", "videos");
  await mkdir(dir, { recursive: true });
  const name = `v-${randomBytes(16).toString("hex")}.${ext}`;
  const full = path.join(dir, name);
  const out = createWriteStream(full);
  let size = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SOURCE_VIDEO_MAX) { await reader.cancel(); throw new Error("300 MB'den büyük"); }
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((resolve, reject) => out.end((e?: Error | null) => (e ? reject(e) : resolve())));
  } catch (e) {
    out.destroy(); await unlink(full).catch(() => {});
    throw e;
  }
  if (size < 1024) { await unlink(full).catch(() => {}); throw new Error("dosya boş"); }
  return { kind: "file", url: `/uploads/videos/${name}`, mime: ext === "webm" ? "video/webm" : "video/mp4", name: url.split("/").pop()?.split("?")[0]?.slice(0, 120) || name, size };
}

/**
 * Kaynak model sayfasından kullanıcının SEÇTİĞİ görselleri ve videoları karta ekler (tek nesne argüman).
 * Görseller bu hesabın /uploads/studio klasörüne indirilip webp'ye çevrilir (dış adrese bağlı kalmasın);
 * YouTube kimlik olarak, mp4/webm dosya olarak eklenir. İndirilemeyenler atlanır ve bildirilir.
 */
export async function importPrintedMedia(input: { mscId: string; images: string[]; videos: PrintVideo[] }): Promise<{ ok: boolean; images?: number; videos?: number; failed?: string[]; error?: string }> {
  const tid = await currentTenantId();
  const mscId = String(input?.mscId ?? "");
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  const imgs = (Array.isArray(input.images) ? input.images : []).filter((u) => typeof u === "string" && /^https:\/\//i.test(u)).slice(0, 16);
  const vids = (Array.isArray(input.videos) ? input.videos : []).slice(0, 6);
  if (!imgs.length && !vids.length) return { ok: false, error: "Önce görsel ya da video seçin." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };

  const failed: string[] = [];
  const savedImgs: string[] = [];
  for (const [i, u] of imgs.entries()) {
    try {
      const raw = await loadImageBytes(u);
      const webp = await sharp(raw, { failOn: "none" }).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
      savedImgs.push(await saveStudioFile(tid, webp, "webp"));
    } catch (e) { failed.push(`Görsel ${i + 1}: ${(e as Error).message}`); }
  }
  const newVids: MscVideo[] = [];
  for (const [i, v] of vids.entries()) {
    if (v?.kind === "youtube") { const id = parseYouTube(String(v.id ?? "")); if (id) newVids.push({ kind: "youtube", id }); continue; }
    if (v?.kind === "file" && typeof v.url === "string" && /^https:\/\//i.test(v.url)) {
      try { newVids.push(await downloadSourceVideo(v.url)); } catch (e) { failed.push(`Video ${i + 1}: ${(e as Error).message}`); }
    }
  }
  if (!savedImgs.length && !newVids.length) return { ok: false, failed, error: "Seçilenlerin hiçbiri indirilemedi (site sunucumuza izin vermiyor olabilir)." };
  await updateMasterStockCard(tid, mscId, {
    ...(savedImgs.length ? { images: Array.from(new Set([...(card.images ?? []), ...savedImgs])) } : {}),
    ...(newVids.length ? { videos: normalizeMscVideos([...(card.videos ?? []), ...newVids]) } : {}),
  });
  return { ok: true, images: savedImgs.length, videos: newVids.length, failed };
}
