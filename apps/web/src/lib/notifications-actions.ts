"use server";
import {
  listMyNotifications, listMyNotificationsPage, unreadNotificationCount, markNotificationRead, markAllNotificationsRead,
  dismissAllNotifications, type NotificationRow,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";

export interface NotificationDto {
  id: string; title: string; body: string; level: string; link: string | null;
  source: string; createdAt: string; read: boolean;
}

async function ctx(): Promise<{ tid: string; uid: string } | null> {
  const [tid, uid] = await Promise.all([currentTenantId(), currentUserId()]);
  return tid && uid ? { tid, uid } : null;
}

export async function getMyNotifications(limit = 20): Promise<NotificationDto[]> {
  const c = await ctx();
  if (!c) return [];
  const rows = await listMyNotifications(c.tid, c.uid, limit);
  return rows.map((n: NotificationRow) => ({
    id: n.id, title: n.title, body: n.body, level: n.level, link: n.link,
    source: n.source, createdAt: n.createdAt.toISOString(), read: n.read,
  }));
}

const toDto = (n: NotificationRow): NotificationDto => ({
  id: n.id, title: n.title, body: n.body, level: n.level, link: n.link,
  source: n.source, createdAt: n.createdAt.toISOString(), read: n.read,
});

export async function getMyNotificationsPage(pageIndex: number, pageSize: number): Promise<{ items: NotificationDto[]; total: number }> {
  const c = await ctx();
  if (!c) return { items: [], total: 0 };
  const { rows, total } = await listMyNotificationsPage(c.tid, c.uid, pageIndex, pageSize);
  return { items: rows.map(toDto), total };
}

export async function getUnreadCount(): Promise<number> {
  const c = await ctx();
  if (!c) return 0;
  return unreadNotificationCount(c.tid, c.uid);
}

export async function markRead(id: string): Promise<{ ok: boolean }> {
  const c = await ctx();
  if (!c) return { ok: false };
  await markNotificationRead(c.tid, c.uid, id);
  return { ok: true };
}

export async function markAllRead(): Promise<{ ok: boolean }> {
  const c = await ctx();
  if (!c) return { ok: false };
  await markAllNotificationsRead(c.tid, c.uid);
  return { ok: true };
}

/** Tüm bildirimleri YALNIZ bu kullanıcı için siler; aynı üyelikteki diğer kullanıcılarınki durur. */
export async function deleteAllMyNotifications(): Promise<{ ok: boolean; count: number }> {
  const c = await ctx();
  if (!c) return { ok: false, count: 0 };
  const count = await dismissAllNotifications(c.tid, c.uid);
  return { ok: true, count };
}
