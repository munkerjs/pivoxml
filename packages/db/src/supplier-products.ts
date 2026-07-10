// Dükkânın panelden girdiği ham ürünler (intake) + hibrit barkod eşleştirme + tenant inceleme kuyruğu.
// Not: Bu kod tabanında çok-tedarikçili "msc_sources" tablosu YOK. Barkod eşleşmesi bilgi amaçlıdır
// (supplier_products.mscId set edilir, mevcut MSC'nin fiyat/stoku DEĞİŞTİRİLMEZ). Onayda ise yeni MSC
// createMasterStockCard ile oluşturulur (supplierId = dükkân). Sipariş yönlendirmesi Faz 2'de bu bağı kullanır.
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { findMscBySkuOrBarcode, createMasterStockCard } from "./msc";

export interface SupplierProductInput {
  name: string;
  barcode?: string | null;
  brand?: string | null;
  category?: string | null;
  price?: string | null;
  stock: number;
  images?: string[];
}

export interface SupplierProductRow {
  id: string;
  supplierId: string;
  name: string;
  barcode: string | null;
  brand: string | null;
  category: string | null;
  price: string | null;
  stock: number;
  images: string[];
  status: "pending" | "linked" | "rejected";
  mscId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Ürün limiti aşımında fırlatılır (web katmanı mesaja çevirir). */
export const LIMIT_ERROR = "SUPPLIER_PRODUCT_LIMIT";

const norm = (v: string | null | undefined) => { const t = (v ?? "").trim(); return t === "" ? null : t; };

/** Dükkânın ürün kaydı. Aynı barkod varsa günceller (limit'e saymaz); yeni ise limit kontrolü yapıp ekler.
 *  Barkod mevcut bir MSC ile eşleşirse status=linked+mscId, aksi halde status=pending. */
export async function upsertSupplierProduct(
  tenantId: string,
  supplierId: string,
  input: SupplierProductInput,
): Promise<{ id: string; status: string; matched: boolean }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const barcode = norm(input.barcode);
    // eşleşme: barkod mevcut bir MSC'ye denk mi?
    const hit = barcode ? await findMscBySkuOrBarcode(tenantId, null, barcode) : null;
    const status = hit ? "linked" : "pending";
    const mscId = hit ? hit.id : null;

    // aynı dükkânda aynı barkod varsa güncelle
    const existing = barcode
      ? (await tx.select({ id: sp.id }).from(sp).where(and(eq(sp.supplierId, supplierId), eq(sp.barcode, barcode))).limit(1))[0]
      : undefined;

    const values = {
      name: input.name.trim().slice(0, 500),
      barcode, brand: norm(input.brand), category: norm(input.category),
      price: norm(input.price), stock: Math.max(0, Math.round(input.stock || 0)),
      images: input.images ?? [], status, mscId, updatedAt: new Date(),
    };

    if (existing) {
      await tx.update(sp).set(values).where(eq(sp.id, existing.id));
      return { id: existing.id, status, matched: !!hit };
    }

    // yeni kayıt → limit kontrolü
    const [cnt] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(eq(sp.supplierId, supplierId));
    const [lim] = await tx.select({ l: schema.supplierPortal.productLimit }).from(schema.supplierPortal)
      .where(eq(schema.supplierPortal.supplierId, supplierId)).limit(1);
    if (lim && (cnt?.c ?? 0) >= lim.l) throw new Error(LIMIT_ERROR);

    const [row] = await tx.insert(sp).values({ tenantId, supplierId, ...values }).returning({ id: sp.id });
    return { id: row.id, status, matched: !!hit };
  });
}

export async function listSupplierProducts(
  tenantId: string,
  supplierId: string,
  page: number,
  pageSize: number,
  opts?: { search?: string; status?: string },
): Promise<{ rows: SupplierProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const conds = [eq(sp.supplierId, supplierId)];
    if (opts?.status) conds.push(eq(sp.status, opts.status));
    if (opts?.search) {
      const q = `%${opts.search}%`;
      conds.push(or(ilike(sp.name, q), ilike(sp.barcode, q))!);
    }
    const where = and(...conds);
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select().from(sp).where(where)
      .orderBy(desc(sp.updatedAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as SupplierProductRow[], total: c };
  });
}

export async function getSupplierProduct(tenantId: string, supplierId: string, id: string): Promise<SupplierProductRow | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [row] = await tx.select().from(sp).where(and(eq(sp.id, id), eq(sp.supplierId, supplierId))).limit(1);
    return (row as SupplierProductRow) ?? null;
  });
}

export async function updateSupplierProduct(
  tenantId: string,
  supplierId: string,
  id: string,
  patch: Partial<SupplierProductInput>,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined) set.name = patch.name.trim().slice(0, 500);
    if (patch.brand !== undefined) set.brand = norm(patch.brand);
    if (patch.category !== undefined) set.category = norm(patch.category);
    if (patch.price !== undefined) set.price = norm(patch.price);
    if (patch.stock !== undefined) set.stock = Math.max(0, Math.round(patch.stock || 0));
    if (patch.images !== undefined) set.images = patch.images;
    await tx.update(sp).set(set).where(and(eq(sp.id, id), eq(sp.supplierId, supplierId)));
  });
}

export async function countSupplierProducts(tenantId: string, supplierId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ c: sql<number>`count(*)::int` }).from(schema.supplierProducts)
      .where(eq(schema.supplierProducts.supplierId, supplierId));
    return r?.c ?? 0;
  });
}

export async function listReviewQueue(
  tenantId: string,
  page: number,
  pageSize: number,
): Promise<{ rows: (SupplierProductRow & { shopName: string })[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers;
    const where = eq(sp.status, "pending");
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, price: sp.price, stock: sp.stock, images: sp.images, status: sp.status,
      mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt, shopName: s.name,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(where)
      .orderBy(desc(sp.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as (SupplierProductRow & { shopName: string })[], total: c };
  });
}

/** Onay: pending ürünü manuel MSC'ye çevirir (supplierId = dükkân), status=linked yapar. */
export async function approveSupplierProduct(tenantId: string, id: string): Promise<{ mscId: string }> {
  const sp = schema.supplierProducts;
  const row = await withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(sp).where(eq(sp.id, id)).limit(1);
    return r as SupplierProductRow | undefined;
  });
  if (!row) throw new Error("NOT_FOUND");
  if (row.status !== "pending") return { mscId: row.mscId ?? "" };
  const { id: mscId } = await createMasterStockCard(tenantId, {
    name: row.name, barcode: row.barcode, brand: row.brand, category: row.category,
    listPrice: row.price, stock: row.stock, images: row.images,
    supplierId: row.supplierId, published: true,
  });
  await withTenant(tenantId, async (tx) => {
    await tx.update(sp).set({ status: "linked", mscId, updatedAt: new Date() }).where(eq(sp.id, id));
  });
  return { mscId };
}

export async function rejectSupplierProduct(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierProducts).set({ status: "rejected", updatedAt: new Date() })
      .where(eq(schema.supplierProducts.id, id));
  });
}
