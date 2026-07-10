"use server";
// Tenant: kendi yayınlanmış ürünlerini (MSC) Keşfet'e koyar (Keşfet'e özel kâr marjı + stok).
import { currentTenantId } from "@/lib/tenant";
import { listDiscoverListings, publishDiscoverListing, removeDiscoverListing, searchMscForDiscover, getMasterStockCard, type DiscoverListingRow, type MscDiscoverHit } from "@velocity/db";
import { marketplaceSalePrice } from "@/lib/msc/publishCore";

export async function myListingsAction(): Promise<DiscoverListingRow[]> {
  const t = await currentTenantId();
  if (!t) return [];
  return listDiscoverListings(t);
}

/** DataGrid sayfalayıcısı: ad/barkod/marka arama + sıralama + stokta filtresi (bellekte, tenant listesi küçük). */
export async function fetchDiscoverListingsPage(q: {
  pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string; onlyInStock?: boolean;
}): Promise<{ rows: DiscoverListingRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  let rows = await listDiscoverListings(t);
  const gf = (q.globalFilter ?? "").trim().toLowerCase();
  if (gf) rows = rows.filter((r) => r.name.toLowerCase().includes(gf) || (r.barcode ?? "").toLowerCase().includes(gf) || (r.brand ?? "").toLowerCase().includes(gf));
  if (q.onlyInStock) rows = rows.filter((r) => r.stock > 0);
  const s = q.sorting?.[0];
  if (s) {
    const dir = s.desc ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      switch (s.id) {
        case "name": return a.name.localeCompare(b.name, "tr") * dir;
        case "barcode": return (a.barcode ?? "").localeCompare(b.barcode ?? "", "tr") * dir;
        case "markupPct": return (parseFloat(a.markupPct) - parseFloat(b.markupPct)) * dir;
        case "price": return (parseFloat(a.price) - parseFloat(b.price)) * dir;
        case "stock": return (a.stock - b.stock) * dir;
        case "deliveryDays": return ((a.deliveryDays ?? 0) - (b.deliveryDays ?? 0)) * dir;
        default: return 0;
      }
    });
  }
  const total = rows.length;
  const start = q.pageIndex * q.pageSize;
  return { rows: rows.slice(start, start + q.pageSize), total };
}

/** Keşfet'e ekleme seçici: boş sorgu = tüm ürünler (ada göre); offset ile sonsuz kaydırma. Sayfa boyutu 20. */
export async function searchMscAction(q: string, offset = 0): Promise<MscDiscoverHit[]> {
  const t = await currentTenantId();
  if (!t) return [];
  return searchMscForDiscover(t, q.trim(), 20, offset);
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
