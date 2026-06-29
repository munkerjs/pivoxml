import { and, count, desc, eq, inArray } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface TenantListRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: Date;
  memberCount: number;
  packageName: string | null;
}

export interface TenantsPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

export async function listTenantsPage(q: TenantsPageQuery, db: Database = getDb()): Promise<{ rows: TenantListRow[]; total: number }> {
  const [{ value: total }] = await db.select({ value: count() }).from(schema.tenants);
  const tenants = await db.select().from(schema.tenants)
    .orderBy(desc(schema.tenants.createdAt))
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

  const rows: TenantListRow[] = tenants.map((t) => ({
    id: t.id, name: t.name, slug: t.slug, status: t.status, createdAt: t.createdAt,
    memberCount: memberMap.get(t.id) ?? 0,
    packageName: pkgMap.get(t.id) ?? null,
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
