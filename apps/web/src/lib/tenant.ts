import { auth } from "@/auth";

interface Membership { tenantId: string; tenantSlug: string; role: string }

/** Aktif kullanıcının (ilk) tenant id'si. */
export async function currentTenantId(): Promise<string | null> {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  return m[0]?.tenantId ?? null;
}
