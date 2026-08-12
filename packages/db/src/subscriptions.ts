import { and, desc, eq, ne } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { getPackage } from "./packages";
import type { ModuleKey, LimitKey } from "./catalog";

export interface SubscriptionRow {
  id: string; tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  status: "pending_payment" | "active" | "past_due" | "canceled" | "expired";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
  currentPeriodStart: Date | null; currentPeriodEnd: Date | null;
  createdAt: Date; updatedAt: Date; canceledAt: Date | null;
}

export interface CreateSubscriptionInput {
  tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
}

export async function createPendingSubscription(input: CreateSubscriptionInput, db: Database = getDb()): Promise<SubscriptionRow> {
  const [row] = await db.insert(schema.subscriptions).values({
    tenantId: input.tenantId, packageId: input.packageId, billingCycle: input.billingCycle,
    status: "pending_payment", priceUsd: input.priceUsd, priceTryLocked: input.priceTryLocked,
    fxRate: input.fxRate, fxSource: input.fxSource,
  }).returning();
  return row as SubscriptionRow;
}

export async function activateSubscription(id: string, db: Database = getDb()): Promise<void> {
  const now = new Date();
  const sub = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.id, id) });
  const end = new Date(now);
  if (sub?.billingCycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  await db.update(schema.subscriptions).set({
    status: "active", currentPeriodStart: now, currentPeriodEnd: end, updatedAt: now,
  }).where(eq(schema.subscriptions.id, id));
  // Aynı tenant'ın ÖNCEKİ aktif aboneliklerini kapat — yoksa her yenileme/yeni satın alma ikinci bir
  // status='active' satırı bırakır; getPlatformStats MRR'ı ve aktif abonelik sayısını mükerrer şişirir.
  if (sub) {
    await db.update(schema.subscriptions).set({ status: "expired", updatedAt: now })
      .where(and(eq(schema.subscriptions.tenantId, sub.tenantId), eq(schema.subscriptions.status, "active"), ne(schema.subscriptions.id, id)));
  }
}

export async function getActiveSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")),
    // DETERMİNİSTİK sıra: created_at eşitliğinde id ile böl → çoklu aktif abonelik olsa bile her sorgu
    // AYNI satırı döndürür (admin gösterimi ile enforcement tutarlı; "gün değişti ama limit değişmedi" bug'ı).
    orderBy: [desc(schema.subscriptions.createdAt), desc(schema.subscriptions.id)],
  });
  return row as SubscriptionRow | undefined;
}

export async function getLatestSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: eq(schema.subscriptions.tenantId, tenantId),
    orderBy: desc(schema.subscriptions.createdAt),
  });
  return row as SubscriptionRow | undefined;
}

/** Tenant'ın aktif abonelik paketi verilen modülü/özelliği içeriyor mu. */
export async function tenantHasModule(tenantId: string, moduleKey: ModuleKey, db: Database = getDb()): Promise<boolean> {
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return false;
  const pkg = await getPackage(sub.packageId, db);
  return !!pkg?.modules.includes(moduleKey);
}

export interface SubscriptionState {
  state: "none" | "active" | "grace" | "locked" | "suspended";
  sub: (SubscriptionRow & { packageName: string; packageId: string }) | null;
  /** active: dönem sonuna kalan gün (0=bugün bitiyor). */
  remainingDays: number;
  /** grace: kilitlenmeye kalan gün. */
  graceDaysLeft: number;
}

/** Tenant'ın abonelik yaşam döngüsü durumu. Dönem bitince graceDays boyunca "grace" (panel açık,
 *  uyarılı); sonrasında "locked" (yalnız ödeme ekranı). Admin paket atarsa yeni dönem → tekrar active. */
export async function getSubscriptionState(tenantId: string, graceDays: number, db: Database = getDb()): Promise<SubscriptionState> {
  // Tenant askıya alındıysa (admin "Askıya Al" veya KVKK hesap silme talebi) her şeyden ÖNCE kesilir —
  // eskiden tenants.status='suspended' hiçbir erişim yolunda zorlanmıyordu, askıya alınan panele girebiliyordu.
  const [tRow] = await db.select({ status: schema.tenants.status }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
  if (tRow?.status === "suspended") return { state: "suspended", sub: null, remainingDays: 0, graceDaysLeft: 0 };
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return { state: "none", sub: null, remainingDays: 0, graceDaysLeft: 0 };
  const pkg = await getPackage(sub.packageId, db);
  const enriched = { ...sub, packageName: pkg?.name ?? "Paket", packageId: sub.packageId };
  if (!sub.currentPeriodEnd) return { state: "active", sub: enriched, remainingDays: 9999, graceDaysLeft: 0 };
  const msLeft = new Date(sub.currentPeriodEnd).getTime() - Date.now();
  if (msLeft >= 0) return { state: "active", sub: enriched, remainingDays: Math.floor(msLeft / 86_400_000), graceDaysLeft: 0 };
  const overdueDays = Math.floor(-msLeft / 86_400_000);
  if (overdueDays < Math.max(0, graceDays)) return { state: "grace", sub: enriched, remainingDays: 0, graceDaysLeft: Math.max(0, graceDays) - overdueDays };
  return { state: "locked", sub: enriched, remainingDays: 0, graceDaysLeft: 0 };
}

/** Yükseltme: mevcut aboneliğin paketini DEĞİŞTİRİR, dönem sonuna DOKUNMAZ (fark ödemesi sonrası).
 *  priceUsd/priceTryLocked verilirse abonelik fiyatını da YENİ pakete günceller — yoksa MRR + admin
 *  detayı eski paketin fiyatını gösterir (sipariş tutarı yalnızca kalan döneme oranlı FARK ödemesidir, L64). */
export async function upgradeSubscriptionPackage(subscriptionId: string, newPackageId: string, db: Database = getDb(), priceUsd?: string, priceTryLocked?: string): Promise<void> {
  const set: Record<string, unknown> = { packageId: newPackageId, updatedAt: new Date() };
  if (priceUsd !== undefined) set.priceUsd = priceUsd;
  if (priceTryLocked !== undefined) set.priceTryLocked = priceTryLocked;
  await db.update(schema.subscriptions).set(set).where(eq(schema.subscriptions.id, subscriptionId));
}

/** Üyelik-bazlı özellik: Tedarikçi/Dükkân Portalı erişimi. Pakete DEĞİL, müşteriye özel açılır (tenants sütunları). */
export async function getTenantPortalAccess(tenantId: string, db: Database = getDb()): Promise<{ enabled: boolean; shopLimit: number | null }> {
  const [row] = await db.select({ enabled: schema.tenants.supplierPortalEnabled, shopLimit: schema.tenants.supplierShopLimit })
    .from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
  return { enabled: !!row?.enabled, shopLimit: row?.shopLimit ?? null };
}
/** Admin: müşteriye Dükkân Portalı üyeliğini açar/kapatır + dükkân limitini ayarlar. */
export async function setTenantPortalAccess(tenantId: string, enabled: boolean, shopLimit: number | null, db: Database = getDb()): Promise<void> {
  await db.update(schema.tenants).set({ supplierPortalEnabled: enabled, supplierShopLimit: shopLimit, updatedAt: new Date() })
    .where(eq(schema.tenants.id, tenantId));
}

/** Aktif paketteki sayısal limit. Müşteriye özel override VARSA onu kullanır. Tanımsız/null → sınırsız (null döner). */
export async function getTenantLimit(tenantId: string, limitKey: LimitKey, db: Database = getDb()): Promise<number | null> {
  const overrides = await getTenantLimitOverrides(tenantId, db);
  if (overrides && limitKey in overrides) {
    const ov = overrides[limitKey];
    return typeof ov === "number" ? ov : null; // override null = bilinçli sınırsız
  }
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return null;
  const pkg = await getPackage(sub.packageId, db);
  const v = pkg?.limits?.[limitKey];
  return typeof v === "number" ? v : null;
}

/** Müşteriye özel limit ez'leri (tenants.limit_overrides). Boş → paket limitleri geçerli. */
export async function getTenantLimitOverrides(tenantId: string, db: Database = getDb()): Promise<Record<string, number | null> | null> {
  const [row] = await db.select({ ov: schema.tenants.limitOverrides }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
  return (row?.ov as Record<string, number | null> | null) ?? null;
}

/** Admin: müşteriye özel limit ez'lerini kaydeder. Boş obje/null → tüm override'ları kaldırır (pakete döner). */
export async function setTenantLimitOverrides(tenantId: string, overrides: Record<string, number | null> | null, db: Database = getDb()): Promise<void> {
  const clean = overrides && Object.keys(overrides).length ? overrides : null;
  await db.update(schema.tenants).set({ limitOverrides: clean, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
}
