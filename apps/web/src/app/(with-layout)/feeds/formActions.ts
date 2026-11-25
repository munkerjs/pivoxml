"use server";
import { redirect } from "next/navigation";
import { createFeed, updateFeed, getFeed, applyFeedDiscountSetting, applyFeedDefaultMarginToMscs, countFeeds, getFeedSampleCache, listMappings, mapProduct, numStrOrNull, detectNumberFormat, type MatchMethod, type FeedCurrency, type NumberFormat, type PField } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { feedFileName, FEED_FILE_DIR } from "@/lib/feeds/feedFile";

/** Çıkış IP'si önbelleği — tespit dış servise gider, her açılışta çağrılmasın. */
let ipCache: { ip: string; at: number } | null = null;
const IP_TTL_MS = 60 * 60 * 1000;

/**
 * Sunucunun XML çekerken kullandığı ÇIKIŞ IP'si (bazı tedarikçiler IP yetkisi ister).
 * Önce SERVER_PUBLIC_IP env'i (ops set eder, dış çağrı yok); yoksa tespit edilip 1 saat önbelleklenir.
 */
export async function getServerOutboundIp(): Promise<{ ip: string | null; source: "env" | "detected" | null; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ip: null, source: null, error: "Oturum yok." };
  const env = process.env.SERVER_PUBLIC_IP?.trim();
  if (env) return { ip: env, source: "env" };
  if (ipCache && Date.now() - ipCache.at < IP_TTL_MS) return { ip: ipCache.ip, source: "detected" };
  try {
    // Sabit, güvendiğimiz uç nokta (kullanıcı girdisi değil) → safeFetch gerekmez.
    const r = await fetch("https://api.ipify.org?format=json", { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { ip: null, source: null, error: `IP servisi HTTP ${r.status}` };
    const j = (await r.json()) as { ip?: string };
    if (!j.ip) return { ip: null, source: null, error: "IP alınamadı." };
    ipCache = { ip: j.ip, at: Date.now() };
    return { ip: j.ip, source: "detected" };
  } catch (e) {
    return { ip: null, source: null, error: (e as Error).message };
  }
}

export async function saveFeed(formData: FormData): Promise<{ ok: boolean; id: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const str = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v === "" ? null : v; };

  let headers: Record<string, string> = {};
  try { const h = String(formData.get("authHeaders") ?? "").trim(); if (h) headers = JSON.parse(h); } catch { headers = {}; }

  const ua = String(formData.get("userAgent") ?? "");
  const uaManual = String(formData.get("userAgentManual") ?? "").trim();
  const cron = String(formData.get("cronExpr") ?? "");
  const cronManual = String(formData.get("cronManual") ?? "").trim();

  const data = {
    supplierId: String(formData.get("supplierId") ?? ""),
    name: String(formData.get("name") ?? "").trim(),
    xmlUrl: String(formData.get("xmlUrl") ?? "").trim(),
    status: formData.get("status") === "on",
    // Üst sınır 1500: bulkUpsertFeedProducts satır başına ~38 parametre bind eder, Postgres tavanı 65535
    // (~1724). Aşırı değer her flush'ı "MAX_PARAMETERS_EXCEEDED" ile patlatıp koşuyu XML hatası gibi bitirir.
    productBatchSize: Math.min(1500, Math.max(1, Number(formData.get("productBatchSize")) || 500)),
    matchMethod: (String(formData.get("matchMethod") ?? "sku_sku")) as MatchMethod,
    productNodePath: str("productNodePath"),
    newProductDays: Math.max(0, Number(formData.get("newProductDays") ?? 0) || 0),
    pricesIncludeVat: formData.get("pricesIncludeVat") === "on",
    discountsEnabled: formData.get("discountsEnabled") === "on",
    defaultProfitMargin: str("defaultProfitMargin"),
    authUsername: str("authUsername"),
    authPassword: String(formData.get("authPassword") ?? ""),
    authHeaders: headers,
    encoding: String(formData.get("encoding") ?? "UTF-8"),
    userAgent: ua === "manual" ? (uaManual || null) : (ua || null),
    proxyIp: str("proxyIp"),
    fallbackCurrency: (String(formData.get("fallbackCurrency") ?? "TRY")) as FeedCurrency,
    numberFormat: (["auto", "comma", "dot"].includes(String(formData.get("numberFormat"))) ? String(formData.get("numberFormat")) : "auto") as NumberFormat,
    fxSource: (String(formData.get("fxSource") ?? "tcmb")) as "tcmb" | "manual" | "xml",
    fxManualUsd: str("fxManualUsd"),
    fxManualEur: str("fxManualEur"),
    fxManualGbp: str("fxManualGbp"),
    fxXmlUsdAttr: str("fxXmlUsdAttr"),
    fxXmlEurAttr: str("fxXmlEurAttr"),
    fxXmlGbpAttr: str("fxXmlGbpAttr"),
    scheduleStatus: formData.get("scheduleStatus") === "on",
    cronExpr: cron === "manual" ? (cronManual || null) : (cron || null),
    // Varyanta böl: enabled=false olsa da yollar korunur (tekrar açınca kaybolmasın). colorPath/sizePath
    // feed'den seçilir (boşsa motor nameN='Renk'/'Beden' etiket-eşleşmesine düşer — geriye uyum).
    variantSplit: {
      enabled: formData.get("variantSplitEnabled") === "on",
      listPath: String(formData.get("variantSplitListPath") ?? "").trim() || "variants.variant",
      colorPath: String(formData.get("variantSplitColorPath") ?? "").trim() || undefined,
      sizePath: String(formData.get("variantSplitSizePath") ?? "").trim() || undefined,
      stockPath: String(formData.get("variantSplitStockPath") ?? "").trim() || "quantity",
      sizeLabel: "Beden",
      colorLabel: "Renk",
    },
  };
  if (id) {
    const before = await getFeed(tid, id);
    await updateFeed(tid, id, data);
    // Dosyadan feed: yeni dosya yüklenip adres değiştiyse eski yüklenen dosyayı sil (disk dolmasın).
    const oldFile = feedFileName(before?.xmlUrl);
    if (oldFile && oldFile !== feedFileName(data.xmlUrl)) {
      try {
        const { rm } = await import("node:fs/promises");
        const path = await import("node:path");
        await rm(path.join(process.cwd(), "public", "uploads", FEED_FILE_DIR, oldFile), { force: true });
      } catch { /* silinemezse kalır; feed'i etkilemez */ }
    }
    // "İskonto Kullan" ayarını mevcut MSC'lere de uygula (kapalı→temizle, açık→kaynaktan geri getir).
    await applyFeedDiscountSetting(tid, id, data.discountsEnabled ?? true);
    // "Varsayılan Kâr Marjı"nı bu feed'in MEVCUT saf ürünlerine de uygula (yeni girilen marj
    // önceden oluşmuş ürünlere de yansısın; devralınan 'fixed' MSC'lere dokunmaz).
    await applyFeedDefaultMarginToMscs(tid, id);
    return { ok: true, id };
  }
  const lim = await limitBlock(tid, "maxFeeds", () => countFeeds(tid), "feed");
  if (lim) return { ok: false, id: "", error: lim };
  const created = await createFeed(tid, data);
  return { ok: true, id: created.id };
}

export interface NumberFormatPreviewRow { raw: string; parsed: string | null }
export interface NumberFormatPreview {
  ok: boolean;
  error?: string;
  suggested: NumberFormat;      // örneklerden otomatik tahmin
  hasPriceMapping: boolean;
  rows: NumberFormatPreviewRow[]; // seçili biçimle ham→çözülmüş
}

/**
 * Feed'in örnek önbelleğinden (sampleCache) fiyat alanının HAM değerlerini alıp seçili sayı biçimiyle
 * çözer — kullanıcı kaydetmeden önce "556,2480 → 556.248 mi 556248 mi?" farkını CANLI görür. Ayrıca
 * örneklerden ayracı otomatik tahmin eder (detectNumberFormat). mapProduct kullanır → mevcut transform'lar
 * dahil, yani üretimdeki değere BİREBİR sadık. Fiyat = kritik alan olduğu için yalnız onu önizler.
 */
export async function previewNumberFormat(feedId: string, format: NumberFormat): Promise<NumberFormatPreview> {
  const empty: NumberFormatPreview = { ok: false, suggested: "auto", hasPriceMapping: false, rows: [] };
  const tid = await currentTenantId();
  if (!tid) return { ...empty, error: "Oturum bulunamadı." };
  if (!feedId) return { ...empty, error: "Önizleme için önce feed'i kaydedin." };
  const fmt: NumberFormat = (["auto", "comma", "dot"].includes(format) ? format : "auto") as NumberFormat;

  const { cache } = await getFeedSampleCache(tid, feedId);
  if (!cache || !cache.products?.length) return { ...empty, error: "Örnek verisi yok. Önce Eşleştirme sekmesinden 'XML Yapısını Getir' ile örnek çekin." };
  const mappings = await listMappings(tid, feedId);
  const hasPriceMapping = mappings.some((m) => m.targetField === "price");
  if (!hasPriceMapping) return { ...empty, error: "Fiyat alanı eşlenmemiş. Önce Eşleştirme sekmesinde 'Fiyat' alanını bir XML yoluna bağlayın." };

  const rawValues: string[] = [];
  for (const p of cache.products.slice(0, 40)) {
    const raw = (mapProduct(p.fields as PField[], mappings).product.price ?? "").trim();
    if (raw !== "") rawValues.push(raw);
  }
  if (rawValues.length === 0) return { ...empty, hasPriceMapping, error: "Örneklerde fiyat değeri bulunamadı." };

  const suggested = detectNumberFormat(rawValues);
  // Tekilleştir (aynı ham değer tekrarını gösterme) ama en çok 15 satır göster.
  const seen = new Set<string>();
  const rows: NumberFormatPreviewRow[] = [];
  for (const raw of rawValues) {
    if (seen.has(raw)) continue;
    seen.add(raw);
    rows.push({ raw, parsed: numStrOrNull(raw, { money: true, sep: fmt }) });
    if (rows.length >= 15) break;
  }
  return { ok: true, suggested, hasPriceMapping, rows };
}
