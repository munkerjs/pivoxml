"use server";
import { redirect } from "next/navigation";
import { createFeed, updateFeed, applyFeedDiscountSetting, applyFeedDefaultMarginToMscs, countFeeds, type MatchMethod, type FeedCurrency } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";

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
    discountsEnabled: formData.get("discountsEnabled") === "on",
    defaultProfitMargin: str("defaultProfitMargin"),
    authUsername: str("authUsername"),
    authPassword: String(formData.get("authPassword") ?? ""),
    authHeaders: headers,
    encoding: String(formData.get("encoding") ?? "UTF-8"),
    userAgent: ua === "manual" ? (uaManual || null) : (ua || null),
    proxyIp: str("proxyIp"),
    fallbackCurrency: (String(formData.get("fallbackCurrency") ?? "TRY")) as FeedCurrency,
    fxSource: (String(formData.get("fxSource") ?? "tcmb")) as "tcmb" | "manual" | "xml",
    fxManualUsd: str("fxManualUsd"),
    fxManualEur: str("fxManualEur"),
    fxManualGbp: str("fxManualGbp"),
    fxXmlUsdAttr: str("fxXmlUsdAttr"),
    fxXmlEurAttr: str("fxXmlEurAttr"),
    fxXmlGbpAttr: str("fxXmlGbpAttr"),
    scheduleStatus: formData.get("scheduleStatus") === "on",
    cronExpr: cron === "manual" ? (cronManual || null) : (cron || null),
  };
  if (id) {
    await updateFeed(tid, id, data);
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
