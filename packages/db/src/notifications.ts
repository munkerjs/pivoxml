import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { getDb, withTenant, type Database } from "./client";
import * as schema from "./schema";

export type NotificationLevel = "info" | "success" | "warning" | "error";
export type NotificationSource = "system" | "admin";

export interface NotificationRow {
  id: string; tenantId: string; userId: string | null;
  title: string; body: string; level: NotificationLevel; link: string | null;
  source: NotificationSource; createdAt: Date; read: boolean;
}

export interface NewNotification {
  userId?: string | null; title: string; body?: string;
  level?: NotificationLevel; link?: string | null; source?: NotificationSource;
}

/** Tek tenant için bildirim oluşturur (RLS bağlamında; worker/sistem olayları buradan). */
export async function createNotification(tenantId: string, n: NewNotification): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.notifications).values({
      tenantId, userId: n.userId ?? null, title: n.title, body: n.body ?? "",
      level: n.level ?? "info", link: n.link ?? null, source: n.source ?? "system",
    });
  });
}

/** Admin: birden çok tenant'a (tenant geneli) bildirim gönderir. RLS-bypass admin handle. */
export async function createNotificationsForTenants(
  tenantIds: string[], n: Omit<NewNotification, "userId" | "source">, db: Database = getDb(),
): Promise<number> {
  if (tenantIds.length === 0) return 0;
  const values = tenantIds.map((tenantId) => ({
    tenantId, userId: null, title: n.title, body: n.body ?? "",
    level: n.level ?? "info", link: n.link ?? null, source: "admin" as const,
  }));
  await db.insert(schema.notifications).values(values);
  return values.length;
}

const visibleFor = (userId: string) =>
  or(isNull(schema.notifications.userId), eq(schema.notifications.userId, userId))!;

/** Kullanıcının gördüğü bildirimler (tenant geneli + kişisel), okundu bilgisiyle. */
export async function listMyNotifications(tenantId: string, userId: string, limit = 20): Promise<NotificationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const n = schema.notifications, r = schema.notificationReads;
    const rows = await tx
      .select({
        id: n.id, tenantId: n.tenantId, userId: n.userId, title: n.title, body: n.body,
        level: n.level, link: n.link, source: n.source, createdAt: n.createdAt,
        read: sql<boolean>`${r.id} is not null`,
      })
      .from(n)
      .leftJoin(r, and(eq(r.notificationId, n.id), eq(r.userId, userId)))
      .where(visibleFor(userId))
      .orderBy(desc(n.createdAt))
      .limit(limit);
    return rows as NotificationRow[];
  });
}

/** Sayfalı bildirim listesi (Tüm Bildirimler sayfası için). */
export async function listMyNotificationsPage(tenantId: string, userId: string, pageIndex: number, pageSize: number): Promise<{ rows: NotificationRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const n = schema.notifications, r = schema.notificationReads;
    const rows = await tx
      .select({
        id: n.id, tenantId: n.tenantId, userId: n.userId, title: n.title, body: n.body,
        level: n.level, link: n.link, source: n.source, createdAt: n.createdAt,
        read: sql<boolean>`${r.id} is not null`,
      })
      .from(n)
      .leftJoin(r, and(eq(r.notificationId, n.id), eq(r.userId, userId)))
      .where(visibleFor(userId))
      .orderBy(desc(n.createdAt))
      .limit(pageSize).offset(pageIndex * pageSize);
    const [{ value }] = await tx.select({ value: sql<number>`count(*)::int` }).from(n).where(visibleFor(userId));
    return { rows: rows as NotificationRow[], total: value };
  });
}

/** Okunmamış bildirim sayısı. */
export async function unreadNotificationCount(tenantId: string, userId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const n = schema.notifications, r = schema.notificationReads;
    const [{ value }] = await tx
      .select({ value: sql<number>`count(*)::int` })
      .from(n)
      .leftJoin(r, and(eq(r.notificationId, n.id), eq(r.userId, userId)))
      .where(and(visibleFor(userId), isNull(r.id)));
    return value;
  });
}

/** YALNIZ bu kullanıcıya özel bildirimler (tenant-geneli broadcast HARİÇ) — dükkân/portal paneli için. */
export async function listUserNotifications(tenantId: string, userId: string, limit = 30): Promise<NotificationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const n = schema.notifications, r = schema.notificationReads;
    const rows = await tx
      .select({
        id: n.id, tenantId: n.tenantId, userId: n.userId, title: n.title, body: n.body,
        level: n.level, link: n.link, source: n.source, createdAt: n.createdAt,
        read: sql<boolean>`${r.id} is not null`,
      })
      .from(n)
      .leftJoin(r, and(eq(r.notificationId, n.id), eq(r.userId, userId)))
      .where(eq(n.userId, userId))
      .orderBy(desc(n.createdAt))
      .limit(limit);
    return rows as NotificationRow[];
  });
}

export async function countUserUnread(tenantId: string, userId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const n = schema.notifications, r = schema.notificationReads;
    const [{ value }] = await tx
      .select({ value: sql<number>`count(*)::int` })
      .from(n)
      .leftJoin(r, and(eq(r.notificationId, n.id), eq(r.userId, userId)))
      .where(and(eq(n.userId, userId), isNull(r.id)));
    return value;
  });
}

/** Tek bildirimi okundu işaretler (idempotent). */
export async function markNotificationRead(tenantId: string, userId: string, notificationId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.notificationReads)
      .values({ tenantId, notificationId, userId })
      .onConflictDoNothing();
  });
}

/** Kullanıcının gördüğü tüm okunmamışları okundu işaretler. */
export async function markAllNotificationsRead(tenantId: string, userId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`
      insert into notification_reads (tenant_id, notification_id, user_id)
      select ${tenantId}::uuid, n.id, ${userId}::uuid
      from notifications n
      where (n.user_id is null or n.user_id = ${userId}::uuid)
        and not exists (select 1 from notification_reads r where r.notification_id = n.id and r.user_id = ${userId}::uuid)
    `);
  });
}
