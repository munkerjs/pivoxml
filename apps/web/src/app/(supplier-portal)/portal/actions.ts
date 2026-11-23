"use server";
// Dükkân paneli server action'ları — supplierId DAİMA session'dan (currentSupplier), gövdeden asla.
import { currentSupplier } from "@/lib/tenant";
import {
  listSupplierProducts, upsertSupplierProduct, updateSupplierProduct, getSupplierProduct,
  getShop, getPortalConfig, setPriceVatMode, syncShopProductsToMsc, listShopCatalog, addShopCatalog, getSupplierProductFacets, lookupProductByBarcode,
  LIMIT_ERROR, type SupplierProductRow, type SupplierProductInput, type SupplierProductFilter, type BarcodeLookup,
} from "@velocity/db";
import { saveUploadedImage } from "@/lib/uploads";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function myProducts(q: DataGridQuery, filter?: SupplierProductFilter): Promise<{ rows: SupplierProductRow[]; total: number }> {
  const s = await currentSupplier();
  if (!s) return { rows: [], total: 0 };
  return listSupplierProducts(s.tenantId, s.supplierId, q.pageIndex, q.pageSize, {
    ...filter, search: q.globalFilter || filter?.search,
  });
}

export async function myProductFacets(): Promise<{ price: { min: number; max: number }; stock: { min: number; max: number } }> {
  const s = await currentSupplier();
  if (!s) return { price: { min: 0, max: 0 }, stock: { min: 0, max: 0 } };
  return getSupplierProductFacets(s.tenantId, s.supplierId);
}

export async function myLimits(): Promise<{ count: number; limit: number }> {
  const s = await currentSupplier();
  if (!s) return { count: 0, limit: 0 };
  const shop = await getShop(s.tenantId, s.supplierId);
  return { count: shop?.productCount ?? 0, limit: shop?.productLimit ?? 0 };
}

/** Dükkânın fiyat KDV modu + limit bilgisi (form üstü). */
export async function myPortalConfig(): Promise<{ priceVatMode: string; count: number; limit: number }> {
  const s = await currentSupplier();
  if (!s) return { priceVatMode: "included", count: 0, limit: 0 };
  const [cfg, shop] = await Promise.all([getPortalConfig(s.tenantId, s.supplierId), getShop(s.tenantId, s.supplierId)]);
  return { priceVatMode: cfg?.priceVatMode ?? "included", count: shop?.productCount ?? 0, limit: shop?.productLimit ?? 0 };
}

export async function setMyPriceVatMode(mode: "included" | "excluded"): Promise<{ ok: boolean }> {
  const s = await currentSupplier();
  if (!s) return { ok: false };
  await setPriceVatMode(s.tenantId, s.supplierId, mode);
  // KDV modu değişince satıştaki kartların maliyeti yeniden hesaplanır → sitelere gider.
  await syncShopProductsToMsc(s.tenantId, s.supplierId).catch(() => {});
  return { ok: true };
}

/** Dükkâna ÖZEL marka/kategori listesi — panelde selectbox besler (tenant kataloğundan bağımsız). */
export async function myCatalog(kind: "brand" | "category"): Promise<{ id: string; value: string }[]> {
  const s = await currentSupplier();
  if (!s) return [];
  return listShopCatalog(s.tenantId, s.supplierId, kind);
}

export async function addToCatalog(kind: "brand" | "category", value: string): Promise<{ ok: boolean; value?: string; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  if (!value.trim()) return { ok: false, error: "Değer boş olamaz." };
  try { const r = await addShopCatalog(s.tenantId, s.supplierId, kind, value.trim()); return { ok: true, value: r.value }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Görsel yükleme — telefondan/kameradan da (accept image + capture). */
export async function uploadShopImage(fd: FormData): Promise<{ ok: boolean; url?: string; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Dosya yok." };
  try { const url = await saveUploadedImage(file, "shop"); return { ok: true, url }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveMyProduct(input: SupplierProductInput): Promise<{ ok: boolean; status?: string; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  if (!input.name?.trim()) return { ok: false, error: "Ürün adı gerekli." };
  if (!input.sku?.trim()) return { ok: false, error: "SKU gerekli." };
  if (input.deliveryDays == null || input.deliveryDays < 1) return { ok: false, error: "Tahmini teslimat süresi (gün) gerekli." };
  if (!input.supplyCommitment) return { ok: false, error: "Tedarik taahhüdünü onaylamalısınız." };
  try {
    const r = await upsertSupplierProduct(s.tenantId, s.supplierId, input);
    // Aynı barkodla güncellenen, satışta olan ürün: yeni fiyat/stok karta + sitelere.
    if (r.status === "linked") await syncShopProductsToMsc(s.tenantId, s.supplierId, [r.id]).catch(() => {});
    return { ok: true, status: r.status };
  } catch (e) {
    const msg = (e as Error).message === LIMIT_ERROR ? "Ürün limitiniz dolu — yeni ürün ekleyemezsiniz." : (e as Error).message;
    return { ok: false, error: msg };
  }
}

export async function updateMyProduct(id: string, patch: Partial<SupplierProductInput>): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  try {
    await updateSupplierProduct(s.tenantId, s.supplierId, id, patch);
    // Satıştaki üründe fiyat/stok değişikliği karta ve sitelere taşınır (değişmeyen kart yeniden gönderilmez).
    await syncShopProductsToMsc(s.tenantId, s.supplierId, [id]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getMyProduct(id: string): Promise<SupplierProductRow | null> {
  const s = await currentSupplier();
  if (!s) return null;
  return getSupplierProduct(s.tenantId, s.supplierId, id);
}

/** Taranan/girilen barkod sistemde varsa ad/sku/marka/kategori döner (form otomatik doldurma). */
export async function lookupBarcode(barcode: string): Promise<BarcodeLookup | null> {
  const s = await currentSupplier();
  if (!s) return null;
  return lookupProductByBarcode(s.tenantId, barcode);
}
