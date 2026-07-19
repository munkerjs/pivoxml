import { and, asc, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import type { ModuleKey, PackageLimits } from "./catalog";

export interface PackageRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  isCustom: boolean;
  isHidden: boolean;
  sortOrder: number;
  priceMonthlyUsd: string;
  priceYearlyUsd: string;
  modules: ModuleKey[];
  limits: PackageLimits;
  discountMonthlyPct: string | null;
  discountYearlyPct: string | null;
  discountStartsAt: Date | null;
  discountEndsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PackageInput {
  name: string;
  slug: string;
  description?: string | null;
  isActive?: boolean;
  isCustom?: boolean;
  isHidden?: boolean;
  sortOrder?: number;
  priceMonthlyUsd?: string;
  priceYearlyUsd?: string;
  modules?: ModuleKey[];
  limits?: PackageLimits;
  discountMonthlyPct?: string | null;
  discountYearlyPct?: string | null;
  discountStartsAt?: Date | null;
  discountEndsAt?: Date | null;
}

export interface PackagesPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

export async function createPackage(input: PackageInput, db: Database = getDb()): Promise<PackageRow> {
  const [row] = await db.insert(schema.packages).values({
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    isActive: input.isActive ?? true,
    isCustom: input.isCustom ?? false,
    isHidden: input.isHidden ?? false,
    sortOrder: input.sortOrder ?? 0,
    priceMonthlyUsd: input.priceMonthlyUsd ?? "0",
    priceYearlyUsd: input.priceYearlyUsd ?? "0",
    modules: input.modules ?? [],
    limits: input.limits ?? {},
    discountMonthlyPct: input.discountMonthlyPct ?? null,
    discountYearlyPct: input.discountYearlyPct ?? null,
    discountStartsAt: input.discountStartsAt ?? null,
    discountEndsAt: input.discountEndsAt ?? null,
  }).returning();
  return row as PackageRow;
}

export async function getPackage(id: string, db: Database = getDb()): Promise<PackageRow | undefined> {
  const row = await db.query.packages.findFirst({ where: eq(schema.packages.id, id) });
  return row as PackageRow | undefined;
}

export async function updatePackage(id: string, patch: Partial<PackageInput>, db: Database = getDb()): Promise<void> {
  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ["name", "slug", "description", "isActive", "isHidden", "sortOrder", "priceMonthlyUsd", "priceYearlyUsd", "modules", "limits", "discountMonthlyPct", "discountYearlyPct", "discountStartsAt", "discountEndsAt"] as const) {
    if (patch[k] !== undefined) set[k] = patch[k];
  }
  await db.update(schema.packages).set(set).where(eq(schema.packages.id, id));
}

export async function deletePackages(ids: string[], db: Database = getDb()): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(schema.packages).where(inArray(schema.packages.id, ids));
}

export async function listActivePackages(db: Database = getDb()): Promise<PackageRow[]> {
  // Public katalog (fiyatlandırma + onboarding + yükseltme): özel ve GİZLİ paketler listelenmez.
  const rows = await db.select().from(schema.packages)
    .where(and(eq(schema.packages.isActive, true), eq(schema.packages.isCustom, false), eq(schema.packages.isHidden, false)))
    .orderBy(asc(schema.packages.sortOrder), asc(schema.packages.priceMonthlyUsd));
  return rows as PackageRow[];
}

/** Admin'in müşteriye ATAYABİLECEĞİ paketler: gizli paketler DAHİL (public'te görünmese de atanabilir),
 *  yalnız ephemeral "Özel Paket" (isCustom) satırları hariç. Bkz. listActivePackages (public katalog). */
export async function listAssignablePackages(db: Database = getDb()): Promise<PackageRow[]> {
  const rows = await db.select().from(schema.packages)
    .where(and(eq(schema.packages.isActive, true), eq(schema.packages.isCustom, false)))
    .orderBy(asc(schema.packages.sortOrder), asc(schema.packages.priceMonthlyUsd));
  return rows as PackageRow[];
}

export async function listPackagesPage(q: PackagesPageQuery, db: Database = getDb()): Promise<{ rows: PackageRow[]; total: number }> {
  const where: SQL | undefined = q.search ? ilike(schema.packages.name, `%${q.search}%`) : undefined;
  const [{ value: total }] = await db.select({ value: count() }).from(schema.packages).where(where);
  const orderCol = q.sort?.id === "name" ? schema.packages.name : schema.packages.sortOrder;
  const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
  const rows = await db.select().from(schema.packages).where(where)
    .orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as PackageRow[], total };
}
