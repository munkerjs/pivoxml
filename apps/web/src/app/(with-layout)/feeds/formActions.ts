"use server";
import { redirect } from "next/navigation";
import { createFeed, updateFeed, applyFeedDiscountSetting, applyFeedDefaultMarginToMscs, type MatchMethod, type FeedCurrency } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function saveFeed(formData: FormData): Promise<{ ok: boolean; id: string }> {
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
    productBatchSize: Number(formData.get("productBatchSize") ?? 500) || 500,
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
  const created = await createFeed(tid, data);
  return { ok: true, id: created.id };
}
