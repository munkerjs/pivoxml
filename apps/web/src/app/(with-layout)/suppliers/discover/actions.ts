"use server";
// Tenant: kendi yayınlanmış ürünlerini (MSC) Keşfet'e koyar (Keşfet'e özel kâr marjı + stok).
import { currentTenantId } from "@/lib/tenant";
import { listDiscoverListings, publishDiscoverListing, removeDiscoverListing, searchMscBySku, getMasterStockCard, type DiscoverListingRow } from "@velocity/db";
import { marketplaceSalePrice } from "@/lib/msc/publishCore";

export async function myListingsAction(): Promise<DiscoverListingRow[]> {
  const t = await currentTenantId();
  if (!t) return [];
  return listDiscoverListings(t);
}

export async function searchMscAction(q: string): Promise<{ id: string; name: string; sku: string }[]> {
  const t = await currentTenantId();
  if (!t || !q.trim()) return [];
  return searchMscBySku(t, q.trim(), 15);
}

/** Ürünün Keşfet baz fiyatı = son nihai KDV-dahil satış fiyatı (kâr %=0). */
export async function mscBaseAction(mscId: string): Promise<{ name: string; basePrice: number } | null> {
  const t = await currentTenantId();
  if (!t) return null;
  const msc = await getMasterStockCard(t, mscId);
  if (!msc) return null;
  return { name: msc.name, basePrice: marketplaceSalePrice(msc, 0) };
}

export async function publishAction(mscId: string, markupPct: number, stock: number, deliveryDays: number | null): Promise<{ ok: boolean; error?: string; price?: number }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (deliveryDays == null || deliveryDays < 1) return { ok: false, error: "Tahmini teslimat süresi (gün) gerekli." };
  const msc = await getMasterStockCard(t, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const price = marketplaceSalePrice(msc, markupPct); // nihai KDV-dahil × (1+kâr%)
  try { await publishDiscoverListing(t, mscId, markupPct, price, stock, deliveryDays); return { ok: true, price }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeListingAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await removeDiscoverListing(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
