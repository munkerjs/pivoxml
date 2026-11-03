"use server";
import {
  listChannelsPage, createChannel, updateChannel, deleteChannels as dbDeleteChannels,
  getChannelCredentials, setChannelConnected, setChannelSettings, countChannels, getChannel, channelPurposeUsage,
  type ChannelRow, type ChannelPurpose, type ChannelInput, type ChannelAuthMethod, type ChannelType, type ChannelCredentials,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { testWooConnection, type WooTestResult } from "@/lib/woo/client";
import { testSmartConnection } from "@/lib/smartstore/client";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchChannelsPage(q: DataGridQuery): Promise<{ rows: ChannelRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, kind: "site" });
}

export async function saveChannel(formData: FormData): Promise<{ ok: boolean; id?: string; purpose?: ChannelPurpose; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const id = str("id");
  const purpose: ChannelPurpose = str("purpose") === "affiliate" ? "affiliate" : "store";
  const input: ChannelInput = {
    name: str("name"), type: (str("type") || "woocommerce") as ChannelType, purpose, storeUrl: str("storeUrl"),
    authMethod: (str("authMethod") || "app_password") as ChannelAuthMethod,
    consumerKey: str("consumerKey") || null,
    consumerSecret: String(formData.get("consumerSecret") ?? ""),
    username: str("username") || null,
    appPassword: String(formData.get("appPassword") ?? ""),
    pricesTaxInclusive: formData.get("pricesTaxInclusive") === "inc",
    smartMatchField: (str("smartMatchField") || "sku") as "sku" | "mpn",
    status: formData.get("status") === "on",
  };
  if (!input.name) return { ok: false, error: "Site adı zorunludur." };
  if (purpose === "affiliate" && input.type !== "woocommerce") return { ok: false, error: "Affiliate siteleri yalnız WooCommerce olabilir." };
  if (id) {
    // Tür değişikliği: yayını olan site karşı türe çevrilirse o ürünler senkronsuz kalır → engelle.
    const cur = await getChannel(tid, id);
    if (cur && cur.purpose !== purpose) {
      const u = await channelPurposeUsage(tid, id);
      if (purpose === "affiliate" && u.storePublications > 0)
        return { ok: false, error: `Bu sitede ${u.storePublications} yayında e-ticaret ürünü var; affiliate türüne çevrilemez. Önce ürünleri yayından kaldırın.` };
      if (purpose === "store" && u.affiliatePublications > 0)
        return { ok: false, error: `Bu sitede ${u.affiliatePublications} affiliate ürün yayını var; e-ticaret türüne çevrilemez. Önce yayınları kaldırın.` };
    }
  }
  if (!id) {
    const lim = await limitBlock(tid, "maxChannels", () => countChannels(tid), "kanal");
    if (lim) return { ok: false, error: lim };
  }
  const cid = id ? (await updateChannel(tid, id, input), id) : (await createChannel(tid, input)).id;
  // Ücretsiz kargo eşiği settings jsonb'de saklanır (₺, KDV dahil). Boş/negatif → 0 (kapalı).
  const fsRaw = parseFloat(String(formData.get("freeShippingThreshold") ?? ""));
  const threshold = Number.isFinite(fsRaw) && fsRaw > 0 ? Math.round(fsRaw * 100) / 100 : 0;
  const costRaw = parseFloat(String(formData.get("shippingCost") ?? ""));
  const cost = Number.isFinite(costRaw) && costRaw > 0 ? Math.round(costRaw * 100) / 100 : 0;
  const posRaw = parseFloat(String(formData.get("posCommissionPct") ?? "").replace(",", "."));
  const posCommissionPct = Number.isFinite(posRaw) && posRaw > 0 ? Math.min(50, Math.round(posRaw * 100) / 100) : 0;
  await setChannelSettings(tid, cid, { freeShipping: { threshold, cost }, posCommissionPct });
  // Kaydettikten sonra bağlantıyı dene; başarılıysa "son bağlantı" tarihini işaretle (akışı bozmadan).
  try {
    const stored = await getChannelCredentials(tid, cid);
    if (stored) {
      const test = stored.type === "smartstore" ? await testSmartConnection(stored) : await testWooConnection(stored);
      if (test.ok) await setChannelConnected(tid, cid);
    }
  } catch { /* test başarısızsa kayıt yine de geçerli */ }
  return { ok: true, id: cid, purpose };
}

export async function deleteChannels(ids: string[]): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDeleteChannels(tid, ids);
}

export interface TestPayload {
  id?: string; type: ChannelType; storeUrl: string; authMethod: ChannelAuthMethod;
  consumerKey?: string; consumerSecret?: string; username?: string; appPassword?: string;
}

export async function testConnection(payload: TestPayload): Promise<WooTestResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const cred: ChannelCredentials = {
    purpose: "store", type: payload.type, authMethod: payload.authMethod, storeUrl: payload.storeUrl, pricesTaxInclusive: false,
    smartMatchField: "sku", sellerId: null, testMode: false, status: true,
    consumerKey: payload.consumerKey || null, consumerSecret: payload.consumerSecret || null,
    username: payload.username || null, appPassword: payload.appPassword || null,
  };
  // Düzenlemede boş bırakılan gizli alanlar için kayıtlı değerleri kullan.
  if (payload.id) {
    const stored = await getChannelCredentials(tid, payload.id);
    if (stored) { cred.consumerSecret ??= stored.consumerSecret; cred.appPassword ??= stored.appPassword; }
  }
  const res = payload.type === "smartstore" ? await testSmartConnection(cred) : await testWooConnection(cred);
  if (res.ok && payload.id) await setChannelConnected(tid, payload.id);
  return res;
}
