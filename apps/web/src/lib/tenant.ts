import { auth } from "@/auth";

interface Membership { tenantId: string; tenantSlug: string; role: string; supplierId?: string | null }

/** Dükkân (supplier) kullanıcısının bağlı tenant + dükkânı. Portal action'ları bunu KULLANIR
 *  (supplierId gövdeden ASLA alınmaz — IDOR koruması). */
export async function currentSupplier(): Promise<{ tenantId: string; supplierId: string } | null> {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const sup = m.find((x) => x.role === "supplier" && x.supplierId);
  return sup && sup.supplierId ? { tenantId: sup.tenantId, supplierId: sup.supplierId } : null;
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
