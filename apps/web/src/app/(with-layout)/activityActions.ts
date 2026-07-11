"use server";
// Aktif oturum ping'i: oturumdaki kullanıcıyı user_activity'ye işler (best-effort).
import { touchUserActivity } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";

export async function pingActivity(path: string): Promise<void> {
  try {
    const session = await auth();
    const u = session?.user as { id?: string; email?: string } | undefined;
    if (!u?.id || !u.email) return;
    const tenantId = await currentTenantId().catch(() => null);
    await touchUserActivity({ userId: u.id, email: u.email, tenantId, path });
  } catch { /* izleme akışı asla sayfayı bozmasın */ }
}
