// Dükkân (tedarikçi portalı) yönetimi: dükkân oluşturma (+login üretimi), listeleme, ayar güncelleme.
// createShop getDb() ile atomiktir (users global tablo + explicit tenant_id, register.ts deseni).
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

export interface ShopInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  productLimit: number;
  fulfillmentMode: "pickup" | "dropship";
  safetyBuffer: number;
  /** Varsayılan kâr (%) — dükkân ürünlerinden açılan kartlara eklenir. */
  profitMargin?: string | null;
}

export interface ShopRow {
  supplierId: string;
  portalId: string;
  name: string;
  email: string | null;
  address: string | null;
  city: string | null;
  district: string | null;
  productLimit: number;
  fulfillmentMode: string;
  safetyBuffer: number;
  priceVatMode: string;
  /** Dükkân ürünlerine eklenen varsayılan kâr (%) — suppliers.default_profit_margin. */
  profitMargin: string | null;
  status: string;
  userId: string | null;
  loginEmail: string | null;
  productCount: number;
}

/** Dükkân + portal profili + login kullanıcısı + membership'i tek transaction'da oluşturur.
 *  login.passwordHash @velocity/auth hashPassword ile web katmanında üretilir. */
export async function createShop(
  tenantId: string,
  input: ShopInput,
  login: { email: string; passwordHash: string },
): Promise<{ supplierId: string; userId: string }> {
  const db = getDb();
  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, login.email) });
  if (existing) throw new Error("EMAIL_TAKEN");
  return db.transaction(async (tx) => {
    const [sup] = await tx.insert(schema.suppliers).values({
      tenantId, name: input.name, email: input.email ?? null, phone1: input.phone ?? null,
      companyAddress: input.address ?? null,
      city: input.city ?? null, district: input.district ?? null,
      xmlIntegrationActive: false, // portal dükkânı XML tedarikçisi değil
      defaultProfitMargin: input.profitMargin ?? null,
    }).returning({ id: schema.suppliers.id });
    await tx.insert(schema.supplierPortal).values({
      tenantId, supplierId: sup.id,
      productLimit: input.productLimit, fulfillmentMode: input.fulfillmentMode, safetyBuffer: input.safetyBuffer,
    });
    const [user] = await tx.insert(schema.users).values({
      email: login.email, name: input.name, passwordHash: login.passwordHash,
    }).returning({ id: schema.users.id });
    await tx.insert(schema.memberships).values({
      tenantId, userId: user.id, role: "supplier", supplierId: sup.id,
    });
    return { supplierId: sup.id, userId: user.id };
  });
}

function shopSelect(tx: Parameters<Parameters<typeof withTenant>[1]>[0]) {
  const sp = schema.supplierPortal, s = schema.suppliers, m = schema.memberships, u = schema.users, prod = schema.supplierProducts;
  return tx.select({
    supplierId: sp.supplierId, portalId: sp.id, name: s.name, email: s.email, address: s.companyAddress,
    city: s.city, district: s.district,
    productLimit: sp.productLimit, fulfillmentMode: sp.fulfillmentMode, safetyBuffer: sp.safetyBuffer,
    priceVatMode: sp.priceVatMode, profitMargin: s.defaultProfitMargin, status: sp.status, userId: m.userId, loginEmail: u.email,
    productCount: sql<number>`(select count(*)::int from ${prod} where ${prod.supplierId} = ${sp.supplierId})`,
  }).from(sp)
    .innerJoin(s, eq(s.id, sp.supplierId))
    .leftJoin(m, and(eq(m.supplierId, sp.supplierId), eq(m.role, "supplier")))
    .leftJoin(u, eq(u.id, m.userId));
}

export async function listShops(tenantId: string): Promise<ShopRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await shopSelect(tx).orderBy(schema.suppliers.name);
    return rows as ShopRow[];
  });
}

export async function getShop(tenantId: string, supplierId: string): Promise<ShopRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await shopSelect(tx).where(eq(schema.supplierPortal.supplierId, supplierId)).limit(1);
    return (rows[0] as ShopRow) ?? null;
  });
}

export async function updateShop(
  tenantId: string,
  supplierId: string,
  patch: Partial<{ productLimit: number; fulfillmentMode: "pickup" | "dropship"; safetyBuffer: number; status: "active" | "suspended"; address: string | null; city: string | null; district: string | null; profitMargin: string | null }>,
): Promise<void> {
  const { address, city, district, profitMargin, ...portalPatch } = patch;
  await withTenant(tenantId, async (tx) => {
    if (Object.keys(portalPatch).length > 0)
      await tx.update(schema.supplierPortal).set({ ...portalPatch, updatedAt: new Date() })
        .where(eq(schema.supplierPortal.supplierId, supplierId));
    if (address !== undefined || city !== undefined || district !== undefined || profitMargin !== undefined)
      await tx.update(schema.suppliers).set({
        ...(profitMargin !== undefined ? { defaultProfitMargin: profitMargin } : {}),
        ...(address !== undefined ? { companyAddress: address } : {}),
        ...(city !== undefined ? { city } : {}),
        ...(district !== undefined ? { district } : {}),
      })
        .where(eq(schema.suppliers.id, supplierId));
  });
}

export async function resetShopPassword(tenantId: string, supplierId: string, newHash: string): Promise<void> {
  const db = getDb();
  const m = await db.select({ userId: schema.memberships.userId }).from(schema.memberships)
    .where(and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.supplierId, supplierId), eq(schema.memberships.role, "supplier")))
    .limit(1);
  if (!m[0]) throw new Error("NO_USER");
  await db.update(schema.users).set({ passwordHash: newHash }).where(eq(schema.users.id, m[0].userId));
}

export async function countShops(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.select({ c: sql<number>`count(*)::int` }).from(schema.supplierPortal);
    return r[0]?.c ?? 0;
  });
}

export interface ShopDashboardStats { shopCount: number; pendingReview: number; pendingOrders: number; activeShops: number }

/** Kontrol paneli dükkân kartları: dükkân sayısı + bekleyen inceleme ürünü + bekleyen dükkân siparişi. */
export async function getShopDashboardStats(tenantId: string): Promise<ShopDashboardStats> {
  return withTenant(tenantId, async (tx) => {
    const s = schema.suppliers, sp = schema.supplierPortal, prod = schema.supplierProducts, so = schema.supplierOrders; void s;
    const [shops] = await tx.select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${sp.status} <> 'suspended')::int`,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId));
    const [review] = await tx.select({ c: sql<number>`count(*)::int` }).from(prod).where(eq(prod.status, "pending"));
    const [orders] = await tx.select({ c: sql<number>`count(*)::int` }).from(so).where(eq(so.status, "pending"));
    return { shopCount: shops?.total ?? 0, activeShops: shops?.active ?? 0, pendingReview: review?.c ?? 0, pendingOrders: orders?.c ?? 0 };
  });
}

/** Dükkânın portal ayarı (fiyat KDV modu vb.) — panel bunu okur/yazar. */
export async function getPortalConfig(tenantId: string, supplierId: string): Promise<{ priceVatMode: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ priceVatMode: schema.supplierPortal.priceVatMode }).from(schema.supplierPortal)
      .where(eq(schema.supplierPortal.supplierId, supplierId)).limit(1);
    return r ?? null;
  });
}

export async function setPriceVatMode(tenantId: string, supplierId: string, mode: "included" | "excluded"): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierPortal).set({ priceVatMode: mode, updatedAt: new Date() })
      .where(eq(schema.supplierPortal.supplierId, supplierId));
  });
}

/** Dükkâna özel marka/kategori listesi (kendi seçicilerini besler; tenant kataloğundan bağımsız). */
export async function listShopCatalog(tenantId: string, supplierId: string, kind: "brand" | "category"): Promise<{ id: string; value: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.supplierCatalog;
    return tx.select({ id: c.id, value: c.value }).from(c)
      .where(and(eq(c.supplierId, supplierId), eq(c.kind, kind))).orderBy(c.value);
  });
}

/** Dükkâna marka/kategori ekler (varsa mevcut değeri döndürür — mükerrer yok). */
export async function addShopCatalog(tenantId: string, supplierId: string, kind: "brand" | "category", value: string): Promise<{ id: string; value: string }> {
  const v = value.trim();
  return withTenant(tenantId, async (tx) => {
    const c = schema.supplierCatalog;
    const [existing] = await tx.select({ id: c.id, value: c.value }).from(c)
      .where(and(eq(c.supplierId, supplierId), eq(c.kind, kind), eq(c.value, v))).limit(1);
    if (existing) return existing;
    const [row] = await tx.insert(c).values({ tenantId, supplierId, kind, value: v }).returning({ id: c.id, value: c.value });
    return row;
  });
}

/** Login/middleware için: supplier kullanıcısının tenant + dükkânını çözer (RLS öncesi, getDb). */
export async function getShopBySupplierUser(userId: string): Promise<{ tenantId: string; supplierId: string } | null> {
  const db = getDb();
  const r = await db.select({ tenantId: schema.memberships.tenantId, supplierId: schema.memberships.supplierId })
    .from(schema.memberships)
    .where(and(eq(schema.memberships.userId, userId), eq(schema.memberships.role, "supplier")))
    .limit(1);
  const row = r[0];
  return row && row.supplierId ? { tenantId: row.tenantId, supplierId: row.supplierId } : null;
}
