"use server";
// Pazaryeri server action'ları — kimlikler şifreli saklanır, client'a asla dönmez.
import {
  createChannel, updateChannel, getChannel, listChannelsPage, deleteChannels, getChannelCredentials, setChannelConnected, countChannels,
  listSyncLogsPage, deleteSyncLogs, clearSyncLogs, listMscPublishTargets, getPublishFilterFacets,
  listCommissions, upsertCommission, bulkSetCommissions, bulkAddCommissionCategories, deleteCommission, deleteCommissions, setCommissionRateForIds, findCommissionRate, getActiveAiConfigForTenant,
  findPublicationByExternalSku, setPublicationResult, getPublication, getMasterStockCard, upsertPublication, insertSyncLogs,
  listChannelPublications, getChannelPublicationFacets,
  type ChannelRow, type ChannelCredentials, type ChannelType, type SyncLogRow, type SyncLogFilter, type MscPublishTarget, type PublishTargetFilter, type PublishFilterFacets, type CommissionRow,
  type ChannelPublicationRow, type ChannelPubFilter, type ChannelPubFacets,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { dateWindows } from "@/lib/orders/dateWindows";
import { limitBlock } from "@/lib/planLimits";
import { marketplaceExVatPrice, marketplaceSalePrice, marketplaceQuantity, mscPricingOf } from "@/lib/msc/publishCore";
import { pdfToText } from "@/lib/pdf";
import { extractCommissionsFromText, type ParsedCommission } from "@/lib/marketplace/commissionImport";
import { getMarketplaceAdapter, isMarketplace, getProviderMeta } from "@/lib/marketplace/registry";
import type { MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder } from "@/lib/marketplace/types";
import type { DataGridQuery } from "@/components/Common/DataGrid";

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
    purpose: "store", type: input.type, authMethod: "rest_api", storeUrl: "", pricesTaxInclusive: true, smartMatchField: "sku",
    consumerKey: input.apiKey ?? null, consumerSecret: input.apiSecret ?? null,
    username: null, appPassword: null, sellerId: input.sellerId, testMode: input.testMode, status: true,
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
  const keyRequired = meta?.apiKeyRequired !== false;
  if ((keyRequired && !input.apiKey) || !input.apiSecret) return { ok: false, error: keyRequired ? "API Key ve Secret zorunlu." : `${meta?.apiSecretLabel ?? "Gizli anahtar"} zorunlu.` };
  const lim = await limitBlock(tid, "maxChannels", () => countChannels(tid), "kanal");
  if (lim) return { ok: false, error: lim };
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
    const adapter = getMarketplaceAdapter(m.type);
    const windows = dateWindows(start, end);
    if (windows.length <= 1) {
      const r = await adapter.fetchOrders(m.c, { startDate: start, endDate: end, status: opts.status, page: opts.page ?? 0, size: 50 });
      return { ok: true, ...r };
    }
    // Trendyol aralığı en çok 2 hafta kabul eder (uzununda yalnız İLK 2 haftayı döner) → 14 günlük parçaları topla,
    // yeniden eskiye sırala, burada sayfala (en çok 2000 sipariş).
    const all: MpOrder[] = [];
    const seen = new Set<string>();
    for (const w of windows) {
      for (let page = 0; page < 10 && all.length < 2000; page++) {
        const r = await adapter.fetchOrders(m.c, { startDate: w.start, endDate: w.end, status: opts.status, page, size: 100 });
        for (const it of r.items) { const k = it.id || it.orderNumber; if (k && seen.has(k)) continue; if (k) seen.add(k); all.push(it); }
        if (r.items.length < 100) break;
      }
    }
    all.sort((a, b) => (b.orderDate?.getTime() ?? 0) - (a.orderDate?.getTime() ?? 0));
    const pg = opts.page ?? 0;
    return { ok: true, items: all.slice(pg * 50, pg * 50 + 50), total: all.length };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Detay sayfası için kanal (kimliksiz görünüm). */
export async function getMarketplace(channelId: string): Promise<ChannelRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  return ch && isMarketplace(ch.type) ? ch : null;
}

/** Kanal senkron geçmişi — DataGrid fetcher (filtreli/sayfalı). */
export async function fetchSyncLogsGrid(channelId: string, q: DataGridQuery, filter?: SyncLogFilter): Promise<{ rows: SyncLogRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listSyncLogsPage(tid, channelId, q.pageIndex, q.pageSize, { ...filter, search: q.globalFilter || filter?.search });
}

/** Seçili senkron kayıtlarını sil. */
export async function deleteSyncLogsAction(ids: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteSyncLogs(tid, ids); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kanalın tüm geçmişini temizle. */
export async function clearSyncLogsAction(channelId: string): Promise<{ ok: boolean; cleared?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, cleared: await clearSyncLogs(tid, channelId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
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

// ————————————————————————— Komisyon Oranları —————————————————————————
// Komisyon oranları pazaryeri TÜRÜNE göre saklanır (Trendyol/Hepsiburada/N11 ayrı setler).
export async function listCommissionsAction(marketplaceType = "trendyol"): Promise<{ ok: boolean; rows?: CommissionRow[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, rows: await listCommissions(tid, marketplaceType) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveCommissionAction(category: string, rate: number, marketplaceType = "trendyol"): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!category.trim()) return { ok: false, error: "Kategori adı gerekli." };
  try { await upsertCommission(tid, { category, rate }, marketplaceType); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteCommissionAction(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  try { await deleteCommission(tid, id); return { ok: true }; }
  catch { return { ok: false }; }
}

/** Seçili komisyon kayıtlarını topluca sil. */
export async function deleteCommissionsAction(ids: string[]): Promise<{ ok: boolean; deleted?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, deleted: await deleteCommissions(tid, ids) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Seçili kayıtların hepsine aynı komisyon oranını ata. */
export async function setCommissionRateForIdsAction(ids: string[], rate: number): Promise<{ ok: boolean; updated?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, updated: await setCommissionRateForIds(tid, ids, rate) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Trendyol'daki TÜM yaprak kategorileri 0 komisyonla ekler (var olan oranlara dokunmaz). */
export async function importAllCategoriesAction(channelId: string): Promise<{ ok: boolean; added?: number; total?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const m = await mpCreds(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  try {
    const adapter = getMarketplaceAdapter(m.type);
    const cats = adapter.listAllCategories ? await adapter.listAllCategories(m.c) : await adapter.searchCategories(m.c, "");
    const names = cats.map((c) => c.path).filter(Boolean);
    if (names.length === 0) return { ok: false, error: "Kategori bulunamadı." };
    const added = await bulkAddCommissionCategories(tid, names, m.type); // kanalın pazaryeri türüne yaz
    return { ok: true, added, total: names.length };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function bulkSaveCommissionsAction(rows: ParsedCommission[], marketplaceType = "trendyol"): Promise<{ ok: boolean; saved?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, saved: await bulkSetCommissions(tid, rows, marketplaceType) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bir kategori için kayıtlı komisyon oranı (hesaplayıcı otomatik-doldurma). */
export async function getCommissionRateAction(category: string, marketplaceType = "trendyol"): Promise<{ ok: boolean; rate: number | null }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, rate: null };
  try { return { ok: true, rate: await findCommissionRate(tid, category, marketplaceType) }; }
  catch { return { ok: false, rate: null }; }
}

/** Serbest metinden AI ile komisyon satırları çıkar (kaydetmez, önizleme döner). */
export async function importCommissionsFromText(text: string): Promise<{ ok: boolean; rows?: ParsedCommission[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!text.trim()) return { ok: false, error: "Metin boş." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg || !cfg.apiKey) return { ok: false, error: "AI anahtarı yok — Araçlar > Entegrasyonlar'dan model seçip API anahtarını girin." };
  try { return { ok: true, rows: await extractCommissionsFromText(cfg, text) }; }
  catch (e) { return { ok: false, error: "AI çıkarımı başarısız: " + (e as Error).message }; }
}

/** PDF'ten metni çıkarıp AI ile komisyon satırları döndürür (kaydetmez, önizleme). */
export async function importCommissionsFromPdf(formData: FormData): Promise<{ ok: boolean; rows?: ParsedCommission[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const file = formData.get("pdf");
  if (!(file instanceof File)) return { ok: false, error: "PDF dosyası gerekli." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg || !cfg.apiKey) return { ok: false, error: "AI anahtarı yok — Araçlar > Entegrasyonlar'dan model seçip API anahtarını girin." };
  try {
    const text = await pdfToText(await file.arrayBuffer());
    if (!text.trim()) return { ok: false, error: "PDF'ten metin çıkarılamadı (taranmış/görsel PDF olabilir)." };
    return { ok: true, rows: await extractCommissionsFromText(cfg, text) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————— Yayınlanan ürün kâr hesabı —————————————————————————
export interface MpProductProfit {
  mscId: string;
  linked: boolean;               // yerel MSC ile eşleşti mi
  title: string;
  netCost: number;               // tedarikçi net maliyeti (KDV hariç, TRY)
  cardPrice: number;             // kart fiyatı (KDV dahil, marj hariç) — marj bunun üstüne eklenir
  vat: number;
  markupPct: number;             // kayıtlı pazaryeri kâr marjı
  category: string | null;
  commissionRate: number | null; // kategoriye göre komisyon oranı (yoksa null)
}

/** Yayınlanan bir pazaryeri ürününün (barkod) kâr hesabı bağlamını döndürür. */
export async function getMpProductProfit(channelId: string, barcode: string): Promise<{ ok: boolean; profit?: MpProductProfit; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const pub = await findPublicationByExternalSku(tid, channelId, barcode);
  if (!pub) return { ok: false, error: "Bu ürün yerel bir karta bağlı değil — kâr hesabı yapılamıyor. (Barkod eşleşmesi bulunamadı.)" };
  const msc = await getMasterStockCard(tid, pub.mscId);
  if (!msc) return { ok: false, error: "Bağlı ürün kartı bulunamadı." };
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const cardPrice = Number((marketplaceExVatPrice(msc) * (1 + vat / 100)).toFixed(2));
  const category = pub.categoryName || msc.category || null;
  const ch = await getChannel(tid, channelId); // kanalın pazaryeri türüne göre komisyon
  const rate = category ? await findCommissionRate(tid, category, ch?.type ?? "trendyol") : null;
  return {
    ok: true,
    profit: {
      mscId: pub.mscId, linked: true, title: msc.name,
      netCost: mscPricingOf(msc).netCostTRY, cardPrice, vat,
      markupPct: pub.mpMarkupPct != null ? parseFloat(pub.mpMarkupPct) || 0 : 0,
      category, commissionRate: rate,
    },
  };
}

/** Yayınlanan ürünün pazaryeri kâr marjını revize eder → yeni fiyatı hesaplayıp pazaryerine gönderir. */
export async function updateMpProductMarkup(channelId: string, barcode: string, markupPct: number): Promise<{ ok: boolean; salePrice?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const pub = await findPublicationByExternalSku(tid, channelId, barcode);
  if (!pub) return { ok: false, error: "Ürün yerel bir karta bağlı değil — marj güncellenemez." };
  const msc = await getMasterStockCard(tid, pub.mscId);
  if (!msc) return { ok: false, error: "Bağlı ürün kartı bulunamadı." };
  const mk = Number.isFinite(markupPct) ? markupPct : 0;
  const sale = marketplaceSalePrice(msc, mk); // KDV dahil + yeni marj
  if (!(sale > 0)) return { ok: false, error: "Satış fiyatı hesaplanamadı — kart maliyet/fiyat alanlarını kontrol edin." };
  const qty = marketplaceQuantity(msc, pub.manualStock, pub.mpMaxStock);
  try {
    const r = await getMarketplaceAdapter(c.type).updatePriceStock(c, [{ barcode, quantity: qty, salePrice: sale, listPrice: sale }]);
    if (!r.ok) return { ok: false, error: r.error };
    await upsertPublication(tid, { mscId: pub.mscId, channelId, mpMarkupPct: String(mk) });
    await insertSyncLogs(tid, [{ channelId, mscId: pub.mscId, sku: barcode, action: "price-stock", salePrice: sale, quantity: qty, batchId: r.batchId ?? null, source: "manual", note: `Kâr marjı %${mk} olarak güncellendi` }]).catch(() => {});
    return { ok: true, salePrice: sale };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kanalın pazaryeri sağlayıcısına ait kargo firmaları (yayın formundaki kargo seçimi için). */
export async function getMpCargoCompanies(channelId: string): Promise<{ id: number; name: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const ch = await getChannel(tid, channelId);
  if (!ch || !isMarketplace(ch.type)) return [];
  try { return getMarketplaceAdapter(ch.type).cargoCompanies; }
  catch { return []; }
}

// ————————————————————————— Yayınlanan ürünler grid (yerel, zengin filtre) —————————————————————————
export async function listChannelPubGrid(channelId: string, q: DataGridQuery, filter: ChannelPubFilter): Promise<{ rows: ChannelPublicationRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const sort = q.sorting[0]?.id; // lastPublished | name | price | stock
  return listChannelPublications(tid, channelId, { ...filter, q: q.globalFilter || filter.q }, q.pageIndex, q.pageSize, sort);
}

export async function getChannelPubFacets(channelId: string): Promise<ChannelPubFacets> {
  const tid = await currentTenantId();
  if (!tid) return { brands: [], categories: [], priceBounds: { min: 0, max: 0 } };
  return getChannelPublicationFacets(tid, channelId);
}

/** Kanalda yayınlanan ürünlerin SKU'ları (kampanya hedef-SKU seçici için). externalSku = TY barkod / HB merchantSku. */
export async function listChannelPubSkus(channelId: string, q?: string): Promise<{ sku: string; name: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelPublications(tid, channelId, { q, status: "published" }, 0, 300, "name");
  return rows.filter((r) => r.externalSku).map((r) => ({ sku: r.externalSku as string, name: r.name }));
}

/** Düzenleme için yayın kaydını (mscId+channelId) döndürür — yayın formunu dolu açmak için. */
export async function getMpPublicationForEdit(channelId: string, mscId: string): Promise<{ ok: boolean; existing?: import("@velocity/db").PublicationRow; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const pub = await getPublication(tid, mscId, channelId);
  if (!pub) return { ok: false, error: "Yayın kaydı bulunamadı." };
  return { ok: true, existing: pub };
}

// ————————————————————————— Toplu işlemler (tüm pazaryerleri) —————————————————————————
/** Seçili ürünlerin (externalSku=Trendyol barkod / HB merchantSku) kâr marjını topluca değiştirir → yeni fiyatı gönderir. */
export async function bulkSetMpMarkup(channelId: string, externalSkus: string[], markupPct: number): Promise<{ ok: boolean; updated?: number; failed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const mk = Number.isFinite(markupPct) ? markupPct : 0;
  const adapter = getMarketplaceAdapter(c.type);
  let updated = 0, failed = 0;
  for (const sku of externalSkus) {
    const pub = await findPublicationByExternalSku(tid, channelId, sku);
    if (!pub) { failed++; continue; }
    const msc = await getMasterStockCard(tid, pub.mscId);
    if (!msc) { failed++; continue; }
    const sale = marketplaceSalePrice(msc, mk);
    const qty = marketplaceQuantity(msc, pub.manualStock, pub.mpMaxStock);
    try {
      const r = await adapter.updatePriceStock(c, [{ barcode: sku, quantity: qty, salePrice: sale, listPrice: sale }]);
      if (!r.ok) { failed++; continue; }
      await upsertPublication(tid, { mscId: pub.mscId, channelId, mpMarkupPct: String(mk) });
      await insertSyncLogs(tid, [{ channelId, mscId: pub.mscId, sku, action: "price-stock", salePrice: sale, quantity: qty, batchId: r.batchId ?? null, source: "manual", note: `Toplu kâr marjı %${mk}` }]).catch(() => {});
      updated++;
    } catch { failed++; }
  }
  return { ok: true, updated, failed };
}

/** Seçili ürünleri topluca satıştan kaldırır (stok 0 gönderilir). */
export async function bulkUnpublishMp(channelId: string, externalSkus: string[]): Promise<{ ok: boolean; removed?: number; failed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const adapter = getMarketplaceAdapter(c.type);
  let removed = 0, failed = 0;
  for (const sku of externalSkus) {
    try {
      const r = await adapter.updatePriceStock(c, [{ barcode: sku, quantity: 0 }]);
      if (!r.ok) { failed++; continue; }
      const pub = await findPublicationByExternalSku(tid, channelId, sku);
      // Yayını 'removed' işaretle: aksi halde status='published' kaldığı için sonraki otomatik senkron
      // (syncPublishedPricesFor) gerçek stoğu geri basıp ürünü SATIŞA geri döndürüyordu.
      if (pub) await setPublicationResult(tid, pub.id, { status: "removed" }).catch(() => {});
      await insertSyncLogs(tid, [{ channelId, mscId: pub?.mscId ?? null, sku, action: "unpublish", quantity: 0, batchId: r.batchId ?? null, source: "manual", note: "Toplu satıştan kaldırıldı (stok 0)" }]).catch(() => {});
      removed++;
    } catch { failed++; }
  }
  return { ok: true, removed, failed };
}
