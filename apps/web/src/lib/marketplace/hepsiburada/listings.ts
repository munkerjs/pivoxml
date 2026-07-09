// Hepsiburada Listing (Listeleme) servisi yardımcıları — satıştaki listinglerin fiyat/stok/durumu.
// Base: listing-external(-sit). Basic auth + UA. Anahtar: merchantSku ve/veya hepsiburadaSku.
// DİKKAT: worker tsx "@/" alias çözmez → yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { hbRequest, hbError, hbMerchantId } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface HbListing {
  hepsiburadaSku: string;
  merchantSku: string;
  productName: string;
  price: number | null;
  availableStock: number;
  isSalable: boolean;
  isLocked: boolean;
  isSuspended: boolean;
  lockReasons: string[];
}

const num = (v: any): number | null => (v == null ? null : Number(String(v).replace(",", ".")) || 0);
const pick = (o: any, ...keys: string[]) => { for (const k of keys) if (o?.[k] != null) return o[k]; return undefined; };

/** Satıcının listinglerini çeker (fiyat/stok/satış durumu). offset/limit zorunlu. */
export async function hbListListings(c: ChannelCredentials, offset: number, limit: number, merchantSku?: string): Promise<{ items: HbListing[]; total: number }> {
  const sp = new URLSearchParams({ offset: String(offset), limit: String(Math.min(limit, 100)) });
  if (merchantSku?.trim()) sp.set("merchantSkuList", merchantSku.trim());
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
  if (!res.ok) throw new Error(await hbError(res));
  const j = (await res.json()) as any;
  const rows: any[] = Array.isArray(j) ? j : (j.listings ?? j.data ?? j.content ?? []);
  const items: HbListing[] = rows.map((p) => ({
    hepsiburadaSku: String(pick(p, "hepsiburadaSku", "HepsiburadaSku", "hbSku") ?? ""),
    merchantSku: String(pick(p, "merchantSku", "MerchantSku") ?? ""),
    productName: String(pick(p, "productName", "ProductName", "name") ?? ""),
    price: num(pick(p, "price", "Price")),
    availableStock: Number(pick(p, "availableStock", "AvailableStock") ?? 0),
    isSalable: !!(pick(p, "isSalable", "IsSalable") ?? false),
    isLocked: !!(pick(p, "isLocked", "IsLocked") ?? false),
    isSuspended: !!(pick(p, "isSuspended", "IsSuspended") ?? false),
    lockReasons: ([] as any[]).concat(pick(p, "lockReasons", "LockReasons") ?? []).map(String).filter(Boolean),
  }));
  const total = Number(pick(j, "totalCount", "totalElements", "total") ?? items.length);
  return { items, total };
}

async function uploadId(c: ChannelCredentials, path: string, body: unknown): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/${path}`, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) return { ok: false, error: await hbError(res) };
  const j = (await res.json().catch(() => ({}))) as any;
  const id = pick(j, "id", "Id", "data") ?? j?.data?.id;
  return { ok: true, id: id ? String(id) : undefined };
}

/** Sadece fiyat güncelle (virgüllü — nokta InvalidPrice verir). */
export async function hbUpdatePrice(c: ChannelCredentials, items: { merchantSku?: string; hepsiburadaSku?: string; price: number }[]) {
  return uploadId(c, "price-uploads", items.map((i) => ({
    ...(i.hepsiburadaSku ? { hepsiburadaSku: i.hepsiburadaSku } : {}),
    ...(i.merchantSku ? { merchantSku: i.merchantSku } : {}),
    price: i.price.toFixed(2).replace(".", ","),
  })));
}

/** Sadece stok güncelle. */
export async function hbUpdateStock(c: ChannelCredentials, items: { merchantSku?: string; hepsiburadaSku?: string; availableStock: number }[]) {
  return uploadId(c, "stock-uploads", items.map((i) => ({
    ...(i.hepsiburadaSku ? { hepsiburadaSku: i.hepsiburadaSku } : {}),
    ...(i.merchantSku ? { merchantSku: i.merchantSku } : {}),
    availableStock: Math.max(0, Math.round(i.availableStock)),
  })));
}

/** Listingi satışa aç (stok+fiyat >0 olmalı). */
export async function hbActivate(c: ChannelCredentials, sku: string): Promise<{ ok: boolean; error?: string }> {
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/sku/${encodeURIComponent(sku)}/activate`, { method: "POST", body: "{}" });
  return res.ok ? { ok: true } : { ok: false, error: await hbError(res) };
}

/** Listingi satışa kapat. */
export async function hbDeactivate(c: ChannelCredentials, sku: string): Promise<{ ok: boolean; error?: string }> {
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/sku/${encodeURIComponent(sku)}/deactivate`, { method: "POST", body: "{}" });
  return res.ok ? { ok: true } : { ok: false, error: await hbError(res) };
}

/** Listingi sil (satıştaki silinemez). */
export async function hbDeleteListing(c: ChannelCredentials, sku: string, merchantSku: string): Promise<{ ok: boolean; error?: string }> {
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/sku/${encodeURIComponent(sku)}/merchantsku/${encodeURIComponent(merchantSku)}`, { method: "DELETE" });
  return res.ok ? { ok: true } : { ok: false, error: await hbError(res) };
}

/** Fiyat kilidini (MinLock/MaxLock) toplu kaldır. */
export async function hbBulkUnlock(c: ChannelCredentials, hbSkuList: string[]): Promise<{ ok: boolean; error?: string }> {
  const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/bulk-unlock`, { method: "POST", body: JSON.stringify({ hbSkuList }) });
  return res.ok ? { ok: true } : { ok: false, error: await hbError(res) };
}

/** SKU bazlı komisyon bilgisi (maks 50 sku). */
export async function hbCommissions(c: ChannelCredentials, skuList: string[]): Promise<{ sku: string; commission: number | null; category: string | null }[]> {
  if (skuList.length === 0) return [];
  const sp = new URLSearchParams({ skuList: skuList.slice(0, 50).join(",") });
  const res = await hbRequest(c, "listing", `/commissions/merchantid/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
  if (!res.ok) throw new Error(await hbError(res));
  const j = (await res.json()) as any;
  const rows: any[] = Array.isArray(j) ? j : (j.data ?? j.commissions ?? j.content ?? []);
  return rows.map((r) => ({
    sku: String(pick(r, "sku", "SKU", "hepsiburadaSku", "HepsiburadaSku", "merchantSku") ?? ""),
    commission: num(pick(r, "commission", "Commission", "commissionRate", "rate")),
    category: (pick(r, "categoryName", "category", "CategoryName") ?? null) as string | null,
  }));
}
