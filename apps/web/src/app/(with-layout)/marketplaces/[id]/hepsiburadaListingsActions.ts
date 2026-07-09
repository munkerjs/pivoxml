"use server";
// Hepsiburada Listeler (Listing) sekmesi server action'ları.
import { getChannelCredentials, insertSyncLogs } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import {
  hbListListings, hbUpdatePrice, hbUpdateStock, hbActivate, hbDeactivate, hbDeleteListing, hbBulkUnlock, hbCommissions,
  type HbListing,
} from "@/lib/marketplace/hepsiburada/listings";

async function creds(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c || c.type !== "hepsiburada") return null;
  return { tid, c };
}

export async function hbListingsAction(channelId: string, offset: number, limit: number, q?: string): Promise<{ ok: boolean; items?: HbListing[]; total?: number; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  try { const r = await hbListListings(m.c, offset, limit, q); return { ok: true, ...r }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function hbUpdatePriceAction(channelId: string, merchantSku: string, hepsiburadaSku: string, price: number): Promise<{ ok: boolean; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const r = await hbUpdatePrice(m.c, [{ merchantSku: merchantSku || undefined, hepsiburadaSku: hepsiburadaSku || undefined, price }]);
  if (!r.ok) return { ok: false, error: r.error };
  await insertSyncLogs(m.tid, [{ channelId, sku: merchantSku || hepsiburadaSku, action: "price-stock", salePrice: price, batchId: r.id ?? null, source: "manual", note: "Fiyat güncellendi (HB Listing)" }]).catch(() => {});
  return { ok: true };
}

export async function hbUpdateStockAction(channelId: string, merchantSku: string, hepsiburadaSku: string, availableStock: number): Promise<{ ok: boolean; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const r = await hbUpdateStock(m.c, [{ merchantSku: merchantSku || undefined, hepsiburadaSku: hepsiburadaSku || undefined, availableStock }]);
  if (!r.ok) return { ok: false, error: r.error };
  await insertSyncLogs(m.tid, [{ channelId, sku: merchantSku || hepsiburadaSku, action: "price-stock", quantity: availableStock, batchId: r.id ?? null, source: "manual", note: "Stok güncellendi (HB Listing)" }]).catch(() => {});
  return { ok: true };
}

export async function hbSetSalableAction(channelId: string, sku: string, salable: boolean): Promise<{ ok: boolean; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const r = salable ? await hbActivate(m.c, sku) : await hbDeactivate(m.c, sku);
  if (!r.ok) return { ok: false, error: r.error };
  await insertSyncLogs(m.tid, [{ channelId, sku, action: salable ? "publish" : "unpublish", source: "manual", note: salable ? "Satışa açıldı (HB)" : "Satışa kapatıldı (HB)" }]).catch(() => {});
  return { ok: true };
}

export async function hbDeleteListingAction(channelId: string, sku: string, merchantSku: string): Promise<{ ok: boolean; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const r = await hbDeleteListing(m.c, sku, merchantSku);
  if (!r.ok) return { ok: false, error: r.error };
  await insertSyncLogs(m.tid, [{ channelId, sku: merchantSku || sku, action: "unpublish", source: "manual", note: "Listing silindi (HB)" }]).catch(() => {});
  return { ok: true };
}

export async function hbBulkUnlockAction(channelId: string, hbSkuList: string[]): Promise<{ ok: boolean; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  if (hbSkuList.length === 0) return { ok: false, error: "Kilidi kaldırılacak SKU seçin." };
  const r = await hbBulkUnlock(m.c, hbSkuList);
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** SKU bazlı komisyon sorgulama (maks 50 sku). Virgülle ayrılmış girdiyi parse eder. */
export async function hbCommissionsAction(channelId: string, skuInput: string): Promise<{ ok: boolean; rows?: { sku: string; commission: number | null; category: string | null }[]; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const skus = skuInput.split(/[,\s\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
  if (skus.length === 0) return { ok: false, error: "En az 1 SKU girin (virgülle ayırın)." };
  try { return { ok: true, rows: await hbCommissions(m.c, skus) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
