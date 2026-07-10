// Dükkânın panelden girdiği ham ürünler (intake) + hibrit barkod eşleştirme + tenant inceleme kuyruğu.
// Not: Bu kod tabanında çok-tedarikçili "msc_sources" tablosu YOK. Barkod eşleşmesi bilgi amaçlıdır
// (supplier_products.mscId set edilir, mevcut MSC'nin fiyat/stoku DEĞİŞTİRİLMEZ). Onayda ise yeni MSC
// createMasterStockCard ile oluşturulur (supplierId = dükkân). Sipariş yönlendirmesi Faz 2'de bu bağı kullanır.
import { and, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { findMscBySkuOrBarcode, createMasterStockCard } from "./msc";

export interface SupplierProductInput {
  name: string;
  sku?: string | null;
  barcode?: string | null;
  brand?: string | null;
  category?: string | null;
  description?: string | null;
  price?: string | null;
  stock: number;
  images?: string[];
  supplyCommitment?: boolean;
}

export interface SupplierProductRow {
  id: string;
  supplierId: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  brand: string | null;
  category: string | null;
  description: string | null;
  price: string | null;
  stock: number;
  images: string[];
  supplyCommitment: boolean;
  discoverable: boolean;
  discoverMarkupPct: string | null;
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
): Promise<{ id: string; status: string }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const barcode = norm(input.barcode);
    // Otomatik kataloğa alma YOK: ürün havuzda "pending" (beklemede) bekler; tenant "Kataloğa Al" der.
    // aynı dükkânda aynı barkod varsa günceller (durum/mscId'ye DOKUNMAZ).
    const existing = barcode
      ? (await tx.select({ id: sp.id, status: sp.status }).from(sp).where(and(eq(sp.supplierId, supplierId), eq(sp.barcode, barcode))).limit(1))[0]
      : undefined;

    const editable = {
      name: input.name.trim().slice(0, 500), sku: norm(input.sku),
      barcode, brand: norm(input.brand), category: norm(input.category), description: norm(input.description),
      price: norm(input.price), stock: Math.max(0, Math.round(input.stock || 0)),
      images: input.images ?? [], supplyCommitment: !!input.supplyCommitment, updatedAt: new Date(),
    };

    if (existing) {
      await tx.update(sp).set(editable).where(eq(sp.id, existing.id));
      return { id: existing.id, status: existing.status };
    }

    // yeni kayıt → limit kontrolü
    const [cnt] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(eq(sp.supplierId, supplierId));
    const [lim] = await tx.select({ l: schema.supplierPortal.productLimit }).from(schema.supplierPortal)
      .where(eq(schema.supplierPortal.supplierId, supplierId)).limit(1);
    if (lim && (cnt?.c ?? 0) >= lim.l) throw new Error(LIMIT_ERROR);

    const [row] = await tx.insert(sp).values({ tenantId, supplierId, ...editable, status: "pending", mscId: null }).returning({ id: sp.id });
    return { id: row.id, status: "pending" };
  });
}

export interface SupplierProductFilter {
  search?: string; status?: string; name?: string; sku?: string; barcode?: string;
  priceMin?: number; priceMax?: number; stockMin?: number; stockMax?: number;
}

export async function listSupplierProducts(
  tenantId: string,
  supplierId: string,
  page: number,
  pageSize: number,
  opts?: SupplierProductFilter,
): Promise<{ rows: SupplierProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const conds: SQL[] = [eq(sp.supplierId, supplierId)];
    if (opts?.status) conds.push(eq(sp.status, opts.status));
    if (opts?.search) { const q = `%${opts.search}%`; conds.push(or(ilike(sp.name, q), ilike(sp.sku, q), ilike(sp.barcode, q))!); }
    if (opts?.name) conds.push(ilike(sp.name, `%${opts.name}%`));
    if (opts?.sku) conds.push(ilike(sp.sku, `%${opts.sku}%`));
    if (opts?.barcode) conds.push(ilike(sp.barcode, `%${opts.barcode}%`));
    if (opts?.priceMin != null) conds.push(sql`${sp.price} is not null and ${sp.price}::numeric >= ${opts.priceMin}`);
    if (opts?.priceMax != null) conds.push(sql`${sp.price} is not null and ${sp.price}::numeric <= ${opts.priceMax}`);
    if (opts?.stockMin != null) conds.push(gte(sp.stock, opts.stockMin));
    if (opts?.stockMax != null) conds.push(lte(sp.stock, opts.stockMax));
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

/** Bir MSC'ye bağlı (kataloğa alınmış) dükkân ürününü + dükkân adını döndürür — MSC kaynak sekmesi için. */
export async function getSupplierProductByMsc(tenantId: string, mscId: string): Promise<(SupplierProductRow & { shopName: string }) | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers;
    const [row] = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, description: sp.description, price: sp.price, stock: sp.stock, images: sp.images,
      supplyCommitment: sp.supplyCommitment, status: sp.status, mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt,
      shopName: s.name,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(eq(sp.mscId, mscId)).limit(1);
    return (row as SupplierProductRow & { shopName: string }) ?? null;
  });
}

/** Dükkânın ürünlerindeki fiyat/stok min-max sınırları — grid filtre kaydırıcılarını besler. */
export async function getSupplierProductFacets(tenantId: string, supplierId: string): Promise<{ price: { min: number; max: number }; stock: { min: number; max: number } }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [r] = await tx.select({
      pmin: sql<number>`coalesce(floor(min(${sp.price}::numeric)), 0)::int`,
      pmax: sql<number>`coalesce(ceil(max(${sp.price}::numeric)), 0)::int`,
      smin: sql<number>`coalesce(min(${sp.stock}), 0)::int`,
      smax: sql<number>`coalesce(max(${sp.stock}), 0)::int`,
    }).from(sp).where(eq(sp.supplierId, supplierId));
    return { price: { min: r?.pmin ?? 0, max: r?.pmax ?? 0 }, stock: { min: r?.smin ?? 0, max: r?.smax ?? 0 } };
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

export interface ShopProductPoolRow extends SupplierProductRow { shopName: string; catalogMscId: string | null }

/** Tüm dükkân ürünleri havuzu (tenant): durum/dükkân/arama filtreli. catalogMscId = barkodu
 *  kataloğunuzda zaten var olan bir MSC'ye denk geliyorsa onun id'si (ipucu). */
export async function listAllShopProducts(
  tenantId: string, page: number, pageSize: number,
  filter?: { status?: string; supplierId?: string; search?: string },
): Promise<{ rows: ShopProductPoolRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers, m = schema.masterStockCards;
    const conds: SQL[] = [];
    if (filter?.status) conds.push(eq(sp.status, filter.status));
    if (filter?.supplierId) conds.push(eq(sp.supplierId, filter.supplierId));
    if (filter?.search) { const q = `%${filter.search}%`; conds.push(or(ilike(sp.name, q), ilike(sp.barcode, q))!); }
    const where = conds.length ? and(...conds) : undefined;
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, description: sp.description, price: sp.price, stock: sp.stock, images: sp.images,
      supplyCommitment: sp.supplyCommitment, discoverable: sp.discoverable, discoverMarkupPct: sp.discoverMarkupPct,
      status: sp.status, mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt, shopName: s.name,
      catalogMscId: sql<string | null>`(select ${m.id} from ${m} where ${m.barcode} = ${sp.barcode} and ${sp.barcode} is not null limit 1)`,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(where)
      .orderBy(desc(sp.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as ShopProductPoolRow[], total: c };
  });
}

/** "Kataloğa Al": barkod kataloğunuzdaki bir MSC'ye denk gelirse ONA bağlar (yeni kart açmaz);
 *  aksi halde yeni MSC oluşturur. status=linked (Satışta), mscId set. */
export async function takeIntoCatalog(tenantId: string, id: string): Promise<{ mscId: string; linkedExisting: boolean }> {
  const sp = schema.supplierProducts;
  const row = await withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(sp).where(eq(sp.id, id)).limit(1);
    return r as SupplierProductRow | undefined;
  });
  if (!row) throw new Error("NOT_FOUND");
  if (row.status === "linked" && row.mscId) return { mscId: row.mscId, linkedExisting: true };
  const hit = row.barcode ? await findMscBySkuOrBarcode(tenantId, null, row.barcode) : null;
  let mscId: string;
  let linkedExisting = false;
  if (hit) { mscId = hit.id; linkedExisting = true; }
  else {
    const created = await createMasterStockCard(tenantId, {
      name: row.name, sku: row.sku, barcode: row.barcode, brand: row.brand, category: row.category,
      shortDescription: row.description, listPrice: row.price, stock: row.stock, images: row.images,
      supplierId: row.supplierId, published: true,
    });
    mscId = created.id;
  }
  await withTenant(tenantId, async (tx) => {
    await tx.update(sp).set({ status: "linked", mscId, updatedAt: new Date() }).where(eq(sp.id, id));
  });
  return { mscId, linkedExisting };
}

// ————————————————————————— Keşfet (dükkânlar-arası pazar) —————————————————————————

export interface DiscoverProductRow {
  id: string; name: string; barcode: string | null; brand: string | null; category: string | null;
  description: string | null; images: string[]; stock: number;
  markupPct: number; basePrice: number; price: number; // price = komisyon dahil (hesaplanan)
}

/** Tenant: bir dükkân ürününü Keşfet'e açar/kapatır + komisyon %'sini ayarlar (yalnız satıştaki ürün). */
export async function setDiscoverable(tenantId: string, id: string, discoverable: boolean, markupPct: number | null): Promise<{ ok: boolean }> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierProducts)
      .set({ discoverable, discoverMarkupPct: markupPct != null ? String(markupPct) : null, updatedAt: new Date() })
      .where(eq(schema.supplierProducts.id, id));
  });
  return { ok: true };
}

/** Keşfet listesi: BAŞKA dükkânların açtığı (discoverable, satışta, stok>0) ürünler.
 *  Kaynak dükkân GİZLİ; fiyat = price*(1+komisyon/100) okuma anında hesaplanır (fiyat güncellenince otomatik yansır). */
export async function listDiscoverProducts(
  tenantId: string, viewerSupplierId: string, page: number, pageSize: number,
  opts?: { search?: string; category?: string },
): Promise<{ rows: DiscoverProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const conds: SQL[] = [eq(sp.discoverable, true), eq(sp.status, "linked"), sql`${sp.supplierId} <> ${viewerSupplierId}`, sql`${sp.stock} > 0`, sql`${sp.price} is not null`];
    if (opts?.category) conds.push(eq(sp.category, opts.category));
    if (opts?.search) { const q = `%${opts.search}%`; conds.push(or(ilike(sp.name, q), ilike(sp.barcode, q), ilike(sp.brand, q))!); }
    const where = and(...conds);
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const priceExpr = sql<number>`round(${sp.price}::numeric * (1 + coalesce(${sp.discoverMarkupPct}, 0) / 100), 2)::float`;
    const rows = await tx.select({
      id: sp.id, name: sp.name, barcode: sp.barcode, brand: sp.brand, category: sp.category,
      description: sp.description, images: sp.images, stock: sp.stock,
      markupPct: sql<number>`coalesce(${sp.discoverMarkupPct}, 0)::float`,
      basePrice: sql<number>`${sp.price}::float`, price: priceExpr,
    }).from(sp).where(where).orderBy(desc(sp.updatedAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as DiscoverProductRow[], total: c };
  });
}

/** Sipariş öncesi tek Keşfet ürünü (kaynak dükkân + hesaplı fiyat dahil). */
export async function getDiscoverProductForOrder(tenantId: string, viewerSupplierId: string, id: string): Promise<(DiscoverProductRow & { supplierId: string; sku: string | null }) | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [row] = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand, category: sp.category,
      description: sp.description, images: sp.images, stock: sp.stock,
      markupPct: sql<number>`coalesce(${sp.discoverMarkupPct}, 0)::float`,
      basePrice: sql<number>`${sp.price}::float`,
      price: sql<number>`round(${sp.price}::numeric * (1 + coalesce(${sp.discoverMarkupPct}, 0) / 100), 2)::float`,
    }).from(sp).where(and(eq(sp.id, id), eq(sp.discoverable, true), eq(sp.status, "linked"), sql`${sp.supplierId} <> ${viewerSupplierId}`)).limit(1);
    return (row as (DiscoverProductRow & { supplierId: string; sku: string | null })) ?? null;
  });
}

export async function rejectSupplierProduct(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierProducts).set({ status: "rejected", updatedAt: new Date() })
      .where(eq(schema.supplierProducts.id, id));
  });
}
