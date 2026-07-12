import { auth } from "@/auth";
import { getTenantPortalAccess } from "@velocity/db";

interface Membership { tenantId: string; tenantSlug: string; role: string; supplierId?: string | null }

/** Dükkân (supplier) kullanıcısının bağlı tenant + dükkânı. Portal action'ları bunu KULLANIR
 *  (supplierId gövdeden ASLA alınmaz — IDOR koruması). Ayrıca tenant'ın Dükkân Portalı ÜYELİĞİ
 *  aktif değilse erişim reddedilir (admin kapatınca/pakette yoksa oturum sürse bile durur). */
export async function currentSupplier(): Promise<{ tenantId: string; supplierId: string } | null> {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const sup = m.find((x) => x.role === "supplier" && x.supplierId);
  if (!sup || !sup.supplierId) return null;
  const access = await getTenantPortalAccess(sup.tenantId);
  if (!access.enabled) return null; // entitlement zorlaması (request-time)
  return { tenantId: sup.tenantId, supplierId: sup.supplierId };
}

/** Aktif kullanıcının (ilk) tenant id'si. */
export async function currentTenantId(): Promise<string | null> {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  return m[0]?.tenantId ?? null;
}

/** Aktif kullanıcının id'si (bildirim okundu takibi vb. için). */
export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return (session?.user as { id?: string } | undefined)?.id ?? null;
}
