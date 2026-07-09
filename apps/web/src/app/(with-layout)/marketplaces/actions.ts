"use server";
// Pazaryeri server action'ları — kimlikler şifreli saklanır, client'a asla dönmez.
import {
  createChannel, updateChannel, getChannel, listChannelsPage, deleteChannels, getChannelCredentials, setChannelConnected,
  listSyncLogsPage, listMscPublishTargets, getPublishFilterFacets,
  type ChannelRow, type ChannelCredentials, type ChannelType, type SyncLogRow, type MscPublishTarget, type PublishTargetFilter, type PublishFilterFacets,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { getMarketplaceAdapter, isMarketplace, getProviderMeta } from "@/lib/marketplace/registry";
import type { MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder } from "@/lib/marketplace/types";
import type { DataGridQuery } from "@/components/common/DataGrid";

export interface MarketplaceInput {
  name: string; type: ChannelType;
  sellerId: string; apiKey?: string; apiSecret?: string; testMode: boolean; status?: boolean;
}

/** Kaydetmeden önce girilen kimliklerle canlı bağlantı testi. */
export async function testMarketplaceInput(input: MarketplaceInput): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!isMarketplace(input.type)) return { ok: false, error: "Geçersiz pazaryeri tipi." };
  const creds: ChannelCredentials = {
    type: input.type, authMethod: "rest_api", storeUrl: "", pricesTaxInclusive: true, smartMatchField: "sku",
    consumerKey: input.apiKey ?? null, consumerSecret: input.apiSecret ?? null,
    username: null, appPassword: null, sellerId: input.sellerId, testMode: input.testMode,
  };
  return getMarketplaceAdapter(input.type).testConnection(creds);
}

export async function createMarketplace(input: MarketplaceInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!isMarketplace(input.type)) return { ok: false, error: "Geçersiz pazaryeri tipi." };
  if (!input.name.trim()) return { ok: false, error: "Ad zorunlu." };
  const meta = getProviderMeta(input.type);
  if ((meta?.sellerIdRequired ?? true) && !input.sellerId.trim()) return { ok: false, error: `${meta?.sellerIdLabel ?? "Satıcı ID"} zorunlu.` };
  if (!input.apiKey || !input.apiSecret) return { ok: false, error: "API Key ve Secret zorunlu." };
  try {
    const { id } = await createChannel(tid, {
      name: input.name.trim(), type: input.type, storeUrl: "", authMethod: "rest_api",
      consumerKey: input.apiKey, consumerSecret: input.apiSecret,
      sellerId: input.sellerId.trim(), testMode: input.testMode,
      pricesTaxInclusive: true, // pazaryeri fiyatları KDV dahildir
      status: input.status ?? true,
    });
    return { ok: true, id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function updateMarketplace(id: string, patch: Partial<MarketplaceInput>): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    await updateChannel(tid, id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.sellerId !== undefined ? { sellerId: patch.sellerId } : {}),
      ...(patch.testMode !== undefined ? { testMode: patch.testMode } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.apiKey ? { consumerKey: patch.apiKey } : {}),
      ...(patch.apiSecret ? { consumerSecret: patch.apiSecret } : {}),
    });
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteMarketplaces(ids: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteChannels(tid, ids); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchMarketplacesPage(q: DataGridQuery): Promise<{ rows: ChannelRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0], kind: "marketplace" });
}

/** Kayıtlı pazaryerinin bağlantısını test eder (başarıda lastConnectedAt güncellenir). */
export async function testMarketplace(channelId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const r = await getMarketplaceAdapter(c.type).testConnection(c);
  if (r.ok) await setChannelConnected(tid, channelId).catch(() => {});
  return r;
}

async function mpCreds(channelId: string): Promise<{ c: ChannelCredentials; type: string } | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return null;
  return { c, type: c.type };
}

export async function searchMpCategories(channelId: string, q: string): Promise<{ ok: boolean; items?: MpCategory[]; error?: string }> {
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, items: await getMarketplaceAdapter(m.type).searchCategories(m.c, q) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchMpCategoryAttributes(channelId: string, categoryId: number): Promise<{ ok: boolean; items?: MpAttribute[]; error?: string }> {
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, items: await getMarketplaceAdapter(m.type).fetchCategoryAttributes(m.c, categoryId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function searchMpBrands(channelId: string, q: string): Promise<{ ok: boolean; items?: MpBrand[]; error?: string }> {
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, items: await getMarketplaceAdapter(m.type).searchBrands(m.c, q) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchMpProducts(channelId: string, page: number, size: number, q?: string): Promise<{ ok: boolean; items?: MpProduct[]; total?: number; error?: string }> {
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { const r = await getMarketplaceAdapter(m.type).fetchProducts(m.c, page, size, q); return { ok: true, ...r }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchMpOrders(channelId: string, opts: { days: number; status?: string; page?: number }): Promise<{ ok: boolean; items?: MpOrder[]; total?: number; error?: string }> {
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try {
    const end = new Date();
    const start = new Date(end.getTime() - Math.max(1, Math.min(90, opts.days)) * 86_400_000);
    const r = await getMarketplaceAdapter(m.type).fetchOrders(m.c, { startDate: start, endDate: end, status: opts.status, page: opts.page ?? 0, size: 50 });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Detay sayfası için kanal (kimliksiz görünüm). */
export async function getMarketplace(channelId: string): Promise<ChannelRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  return ch && isMarketplace(ch.type) ? ch : null;
}

/** Kanal senkron geçmişi (fiyat/stok/yayın kayıtları). */
export async function fetchSyncLogs(channelId: string, pageIndex: number): Promise<{ ok: boolean; rows?: SyncLogRow[]; total?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { const r = await listSyncLogsPage(tid, channelId, pageIndex, 50); return { ok: true, ...r }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Pazaryerine gönderilecek ürün seçici: filtreli + sayfalı; bu kanaldakiler hariç. */
export async function listPublishTargets(channelId: string, filter: PublishTargetFilter, offset: number): Promise<{ ok: boolean; items?: MscPublishTarget[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, items: await listMscPublishTargets(tid, channelId, filter, offset, 30) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Ürün seçici filtre seçenekleri (marka/kategori/tedarikçi/feed). */
export async function getPublishFacets(): Promise<{ ok: boolean; facets?: PublishFilterFacets; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, facets: await getPublishFilterFacets(tid) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
