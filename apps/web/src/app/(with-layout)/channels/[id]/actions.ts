"use server";
import { getChannelCredentials, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";

export interface WooProduct {
  id: number; name: string; sku: string; price: string; regularPrice: string;
  stock: number | null; stockStatus: string; status: string; image: string | null; permalink: string;
}
export interface WooOrder { id: number; number: string; status: string; total: string; currency: string; customer: string; date: string }

async function cred(channelId: string): Promise<ChannelCredentials | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}
async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* json değil */ }
  return m;
}

export async function fetchSiteProducts(channelId: string, page = 1, search?: string): Promise<{ ok: boolean; products?: WooProduct[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const qs = new URLSearchParams({ per_page: "20", page: String(page), ...(search ? { search } : {}) });
    const res = await wooRequest(c, `/products?${qs.toString()}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const arr = (await res.json()) as Record<string, unknown>[];
    return {
      ok: true, products: arr.map((p) => ({
        id: Number(p.id), name: String(p.name ?? ""), sku: String(p.sku ?? ""), price: String(p.price ?? ""),
        regularPrice: String(p.regular_price ?? ""), stock: p.stock_quantity == null ? null : Number(p.stock_quantity),
        stockStatus: String(p.stock_status ?? ""), status: String(p.status ?? ""),
        image: (p.images as { src?: string }[] | undefined)?.[0]?.src ?? null, permalink: String(p.permalink ?? ""),
      })),
    };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchSiteOrders(channelId: string, page = 1): Promise<{ ok: boolean; orders?: WooOrder[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/orders?per_page=20&page=${page}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const arr = (await res.json()) as Record<string, unknown>[];
    return {
      ok: true, orders: arr.map((o) => {
        const b = o.billing as { first_name?: string; last_name?: string } | undefined;
        return {
          id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""), total: String(o.total ?? ""),
          currency: String(o.currency ?? ""), customer: `${b?.first_name ?? ""} ${b?.last_name ?? ""}`.trim() || "—", date: String(o.date_created ?? ""),
        };
      }),
    };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface WooProductPatch { name?: string; regular_price?: string; stock_quantity?: number; status?: string }
export async function updateSiteProduct(channelId: string, productId: number, patch: WooProductPatch): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const body: Record<string, unknown> = {};
    if (patch.name != null) body.name = patch.name;
    if (patch.regular_price != null) body.regular_price = patch.regular_price;
    if (patch.stock_quantity != null) { body.stock_quantity = patch.stock_quantity; body.manage_stock = true; }
    if (patch.status != null) body.status = patch.status;
    const res = await wooRequest(c, `/products/${productId}`, { method: "PUT", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
