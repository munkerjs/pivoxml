"use server";
import {
  listChannelsPage, createChannel, updateChannel, deleteChannels as dbDeleteChannels,
  getChannelCredentials, setChannelConnected,
  type ChannelRow, type ChannelInput, type ChannelAuthMethod, type ChannelType, type ChannelCredentials,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { testWooConnection, type WooTestResult } from "@/lib/woo/client";
import { testSmartConnection } from "@/lib/smartstore/client";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchChannelsPage(q: DataGridQuery): Promise<{ rows: ChannelRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}

export async function saveChannel(formData: FormData): Promise<{ ok: boolean; id?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const id = str("id");
  const input: ChannelInput = {
    name: str("name"), type: (str("type") || "woocommerce") as ChannelType, storeUrl: str("storeUrl"),
    authMethod: (str("authMethod") || "app_password") as ChannelAuthMethod,
    consumerKey: str("consumerKey") || null,
    consumerSecret: String(formData.get("consumerSecret") ?? ""),
    username: str("username") || null,
    appPassword: String(formData.get("appPassword") ?? ""),
    pricesTaxInclusive: formData.get("pricesTaxInclusive") === "inc",
    status: formData.get("status") === "on",
  };
  if (!input.name) return { ok: false, error: "Site adı zorunludur." };
  if (id) { await updateChannel(tid, id, input); return { ok: true, id }; }
  const created = await createChannel(tid, input);
  return { ok: true, id: created.id };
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
    type: payload.type, authMethod: payload.authMethod, storeUrl: payload.storeUrl, pricesTaxInclusive: false,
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
