import { and, asc, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { countAiRequestsThisMonth } from "./ai";
import type { PackageLimits } from "./catalog";

export interface TenantListRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: Date;
  memberCount: number;
  packageName: string | null;
  aiCostUsd: number;
}

export interface TenantsPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

export async function listTenantsPage(q: TenantsPageQuery, db: Database = getDb()): Promise<{ rows: TenantListRow[]; total: number }> {
  // Arama (müşteri adı) + sıralama artık sunucuda uygulanıyor (eskiden yok sayılıyordu, L2/L10).
  const s = q.search?.trim();
  const where = s ? ilike(schema.tenants.name, `%${s}%`) : undefined;
  const sortCol = q.sort?.id === "name" ? schema.tenants.name : q.sort?.id === "status" ? schema.tenants.status : schema.tenants.createdAt;
  const order = q.sort ? (q.sort.desc ? desc(sortCol) : asc(sortCol)) : desc(schema.tenants.createdAt);
  const [{ value: total }] = await db.select({ value: count() }).from(schema.tenants).where(where);
  const tenants = await db.select().from(schema.tenants).where(where)
    .orderBy(order)
    .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  const ids = tenants.map((t) => t.id);
  if (ids.length === 0) return { rows: [], total };

  const memberRows = await db.select({ tenantId: schema.memberships.tenantId, c: count() })
    .from(schema.memberships).where(inArray(schema.memberships.tenantId, ids))
    .groupBy(schema.memberships.tenantId);
  const memberMap = new Map(memberRows.map((m) => [m.tenantId, Number(m.c)]));

  const subRows = await db.select({ tenantId: schema.subscriptions.tenantId, packageName: schema.packages.name })
    .from(schema.subscriptions)
    .innerJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
    .where(and(inArray(schema.subscriptions.tenantId, ids), eq(schema.subscriptions.status, "active")));
  const pkgMap = new Map(subRows.map((s) => [s.tenantId, s.packageName]));

  const aiRows = await db.select({ tenantId: schema.aiUsageLogs.tenantId, cost: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)` })
    .from(schema.aiUsageLogs).where(inArray(schema.aiUsageLogs.tenantId, ids)).groupBy(schema.aiUsageLogs.tenantId);
  const aiMap = new Map(aiRows.map((a) => [a.tenantId, Number(a.cost)]));

  const rows: TenantListRow[] = tenants.map((t) => ({
    id: t.id, name: t.name, slug: t.slug, status: t.status, createdAt: t.createdAt,
    memberCount: memberMap.get(t.id) ?? 0,
    packageName: pkgMap.get(t.id) ?? null,
    aiCostUsd: aiMap.get(t.id) ?? 0,
  }));
  return { rows, total };
}

export interface TenantMember {
  userId: string; email: string; name: string | null; role: string; isPlatformAdmin: boolean;
}
export interface TenantAdminDetail {
  tenant: { id: string; name: string; slug: string; status: string; createdAt: Date };
  members: TenantMember[];
  subscription: {
    id: string; status: string; billingCycle: string; packageName: string;
    priceUsd: string; priceTryLocked: string;
    currentPeriodStart: Date | null; currentPeriodEnd: Date | null;
  } | null;
  company: { legalName: string; taxNumber: string; city: string } | null;
}

export async function getTenantAdminDetail(tenantId: string, db: Database = getDb()): Promise<TenantAdminDetail | null> {
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenantId) });
  if (!tenant) return null;

  const members = await db.select({
    userId: schema.users.id, email: schema.users.email, name: schema.users.name,
    role: schema.memberships.role, isPlatformAdmin: schema.users.isPlatformAdmin,
  }).from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .where(eq(schema.memberships.tenantId, tenantId));

  const sub = await db.select({
    id: schema.subscriptions.id, status: schema.subscriptions.status, billingCycle: schema.subscriptions.billingCycle,
    packageName: schema.packages.name, priceUsd: schema.subscriptions.priceUsd, priceTryLocked: schema.subscriptions.priceTryLocked,
    currentPeriodStart: schema.subscriptions.currentPeriodStart, currentPeriodEnd: schema.subscriptions.currentPeriodEnd,
  }).from(schema.subscriptions)
    .innerJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
    .where(and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")))
    .orderBy(desc(schema.subscriptions.createdAt)).limit(1);

  const company = await db.query.companyProfiles.findFirst({ where: eq(schema.companyProfiles.tenantId, tenantId) });

  return {
    tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, status: tenant.status, createdAt: tenant.createdAt },
    members: members as TenantMember[],
    subscription: sub[0] ?? null,
    company: company ? { legalName: company.legalName, taxNumber: company.taxNumber, city: company.city } : null,
  };
}

export interface PlatformStats {
  tenants: { total: number; active: number; onboarding: number; suspended: number };
  users: number; platformAdmins: number;
  activeSubscriptions: number; mrrUsd: number;
  aiCostUsd: number; aiRequests: number;
  signups30d: number;
  recentTenants: { id: string; name: string; status: string; createdAt: Date; packageName: string | null }[];
}

/** Admin panosu için platform geneli istatistikler. */
export async function getPlatformStats(db: Database = getDb()): Promise<PlatformStats> {
  const [tenAgg] = await db.select({
    total: count(),
    active: sql<number>`count(*) filter (where ${schema.tenants.status} = 'active')::int`,
    onboarding: sql<number>`count(*) filter (where ${schema.tenants.status} = 'onboarding')::int`,
    suspended: sql<number>`count(*) filter (where ${schema.tenants.status} = 'suspended')::int`,
    signups30: sql<number>`count(*) filter (where ${schema.tenants.createdAt} > now() - interval '30 days')::int`,
  }).from(schema.tenants);
  const [{ value: users }] = await db.select({ value: count() }).from(schema.users);
  const [{ value: platformAdmins }] = await db.select({ value: count() }).from(schema.users).where(eq(schema.users.isPlatformAdmin, true));
  const [subAgg] = await db.select({
    activeSubscriptions: count(),
    mrr: sql<string>`coalesce(sum(case when ${schema.subscriptions.billingCycle} = 'yearly' then ${schema.subscriptions.priceUsd}/12 else ${schema.subscriptions.priceUsd} end),0)`,
  }).from(schema.subscriptions).where(eq(schema.subscriptions.status, "active"));
  const [ai] = await db.select({ cost: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`, n: count() }).from(schema.aiUsageLogs);
  const recentTenants = await db.select({
    id: schema.tenants.id, name: schema.tenants.name, status: schema.tenants.status, createdAt: schema.tenants.createdAt,
    packageName: schema.packages.name,
  }).from(schema.tenants)
    .leftJoin(schema.subscriptions, and(eq(schema.subscriptions.tenantId, schema.tenants.id), eq(schema.subscriptions.status, "active")))
    .leftJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
    .orderBy(desc(schema.tenants.createdAt)).limit(8);
  return {
    tenants: { total: Number(tenAgg.total), active: tenAgg.active, onboarding: tenAgg.onboarding, suspended: tenAgg.suspended },
    users: Number(users), platformAdmins: Number(platformAdmins),
    activeSubscriptions: Number(subAgg.activeSubscriptions), mrrUsd: Number(subAgg.mrr),
    aiCostUsd: Number(ai?.cost ?? 0), aiRequests: Number(ai?.n ?? 0),
    signups30d: tenAgg.signups30,
    recentTenants: recentTenants.map((r) => ({ ...r, status: String(r.status) })) as PlatformStats["recentTenants"],
  };
}

export interface TenantUsage {
  suppliers: number; feeds: number; poolProducts: number; mscCards: number; channels: number;
  competitorTracked: number; aiVisibilityTargets: number; users: number;
  aiCostUsd: number; aiRequests: number;
  limits: PackageLimits;
}

/** Admin: bir müşterinin kullanım sayaçları + aktif paket limitleri + AI harcaması. RLS'siz (tenant_id filtresiyle). */
export async function getTenantUsage(tenantId: string, db: Database = getDb()): Promise<TenantUsage> {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const cntBy = async (table: { tenantId: any }): Promise<number> => {
    const [r] = await db.select({ v: count() }).from(table as any).where(eq(table.tenantId, tenantId));
    return Number(r.v);
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const [suppliers, feeds, poolProducts, mscCards, channels, competitorTracked, aiVisibilityTargets, users] = await Promise.all([
    cntBy(schema.suppliers), cntBy(schema.supplierFeeds), cntBy(schema.feedProducts), cntBy(schema.masterStockCards),
    cntBy(schema.channels), cntBy(schema.competitorLinks), cntBy(schema.aiVisibilityTargets), cntBy(schema.memberships),
  ]);
  // aiCostUsd = TÜM zamanların maliyeti (harcama kartı); aiRequests = yalnız BU AY (maxAiRequestsPerMonth
  // aylık kotayla kıyaslanıyor — tüm-zaman toplamı bölününce sahte "aşım" gösteriyordu, L3). Aylık sayım
  // enforcement ile aynı fonksiyondan (status='ok', bu ay).
  const [ai] = await db.select({ cost: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)` })
    .from(schema.aiUsageLogs).where(eq(schema.aiUsageLogs.tenantId, tenantId));
  const aiRequestsThisMonth = await countAiRequestsThisMonth(tenantId, db);
  const [subPkg] = await db.select({ limits: schema.packages.limits }).from(schema.subscriptions)
    .innerJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
    .where(and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")))
    .orderBy(desc(schema.subscriptions.createdAt)).limit(1);
  return {
    suppliers, feeds, poolProducts, mscCards, channels, competitorTracked, aiVisibilityTargets, users,
    aiCostUsd: Number(ai?.cost ?? 0), aiRequests: aiRequestsThisMonth,
    limits: (subPkg?.limits as PackageLimits) ?? {},
  };
}

/** Admin: müşteriyi askıya al / aktifleştir (aboneliğe dokunmaz). */
export async function setTenantStatus(tenantId: string, status: "active" | "suspended", db: Database = getDb()): Promise<void> {
  await db.update(schema.tenants).set({ status, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
}

export async function cancelTenantSubscription(tenantId: string, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.update(schema.subscriptions)
    .set({ status: "canceled", canceledAt: now, updatedAt: now })
    .where(and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")));
  await db.update(schema.tenants).set({ status: "suspended", updatedAt: now }).where(eq(schema.tenants.id, tenantId));
}

/** Admin tarafından paket atama: varsa aktif aboneliği iptal eder, yeni aktif abonelik açar, tenant'ı aktifleştirir. */
export async function adminAssignPackage(
  tenantId: string, packageId: string, billingCycle: "monthly" | "yearly", db: Database = getDb(),
): Promise<void> {
  const now = new Date();
  const pkg = await db.query.packages.findFirst({ where: eq(schema.packages.id, packageId) });
  if (!pkg) throw new Error("PACKAGE_NOT_FOUND");
  await db.update(schema.subscriptions)
    .set({ status: "canceled", canceledAt: now, updatedAt: now })
    .where(and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")));
  const end = new Date(now);
  if (billingCycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  await db.insert(schema.subscriptions).values({
    tenantId, packageId, billingCycle, status: "active",
    priceUsd: billingCycle === "yearly" ? pkg.priceYearlyUsd : pkg.priceMonthlyUsd,
    priceTryLocked: "0", fxRate: "0", fxSource: "admin",
    currentPeriodStart: now, currentPeriodEnd: end,
  });
  await db.update(schema.tenants).set({ status: "active", updatedAt: now }).where(eq(schema.tenants.id, tenantId));
}

export async function setPlatformAdmin(userId: string, value: boolean, db: Database = getDb()): Promise<void> {
  await db.update(schema.users).set({ isPlatformAdmin: value }).where(eq(schema.users.id, userId));
}

/** id → müşteri adı eşlemesi (kuyruk panosu gibi platform ekranları için). */
export async function getTenantNames(ids: string[], db: Database = getDb()): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const rows = await db.select({ id: schema.tenants.id, name: schema.tenants.name })
    .from(schema.tenants).where(inArray(schema.tenants.id, uniq));
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}
