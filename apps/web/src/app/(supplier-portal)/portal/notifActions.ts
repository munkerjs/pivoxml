"use server";
// Dükkân paneli bildirimleri — dükkân kullanıcısının kendi bildirimleri (scope: currentSupplier + userId).
import { currentSupplier, currentUserId } from "@/lib/tenant";
import { listMyNotifications, unreadNotificationCount, markNotificationRead, markAllNotificationsRead, type NotificationRow } from "@velocity/db";

async function ctx() {
  const [s, uid] = await Promise.all([currentSupplier(), currentUserId()]);
  return s && uid ? { tenantId: s.tenantId, uid } : null;
}

export async function myNotifications(): Promise<{ rows: NotificationRow[]; unread: number }> {
  const c = await ctx();
  if (!c) return { rows: [], unread: 0 };
  const [rows, unread] = await Promise.all([
    listMyNotifications(c.tenantId, c.uid, 30),
    unreadNotificationCount(c.tenantId, c.uid),
  ]);
  return { rows, unread };
}

export async function myUnreadCount(): Promise<number> {
  const c = await ctx();
  if (!c) return 0;
  return unreadNotificationCount(c.tenantId, c.uid);
}

export async function markNotif(id: string): Promise<void> {
  const c = await ctx();
  if (!c) return;
  await markNotificationRead(c.tenantId, c.uid, id);
}

export async function markAllNotifs(): Promise<void> {
  const c = await ctx();
  if (!c) return;
  await markAllNotificationsRead(c.tenantId, c.uid);
}
