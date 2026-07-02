"use server";
import { createNotificationsForTenants, listTenantsPage, type NotificationLevel } from "@velocity/db";
import { auth } from "@/auth";

export interface SendInput {
  title: string; body: string; level: NotificationLevel;
  target: "all" | "tenants"; tenantIds: string[];
}

export async function sendAdminNotification(input: SendInput): Promise<{ ok: boolean; error?: string; count?: number }> {
  const session = await auth();
  if (!(session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin) return { ok: false, error: "Yetkisiz." };
  if (!input.title.trim()) return { ok: false, error: "Başlık gerekli." };

  let ids: string[];
  if (input.target === "all") {
    const { rows } = await listTenantsPage({ pageIndex: 0, pageSize: 10000 });
    ids = rows.map((r) => r.id);
  } else {
    ids = input.tenantIds.filter(Boolean);
    if (ids.length === 0) return { ok: false, error: "En az bir müşteri seçin." };
  }
  const count = await createNotificationsForTenants(ids, { title: input.title.trim(), body: input.body.trim(), level: input.level });
  return { ok: true, count };
}
