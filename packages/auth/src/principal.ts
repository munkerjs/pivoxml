import { eq } from "drizzle-orm";
import { schema, type Database } from "@velocity/db";
import type { Principal } from "./types";

/** E-postadan Principal çözer (şifre kontrolü YOK — OAuth/Google girişi sonrası kullanılır).
 * Kullanıcı kayıtlı değilse null: Google ile yalnız mevcut hesaplara giriş yapılabilir. */
export async function principalByEmail(db: Database, email: string): Promise<Principal | null> {
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user) return null;

  const rows = await db
    .select({
      tenantId: schema.memberships.tenantId,
      tenantSlug: schema.tenants.slug,
      role: schema.memberships.role,
      supplierId: schema.memberships.supplierId,
    })
    .from(schema.memberships)
    .innerJoin(schema.tenants, eq(schema.memberships.tenantId, schema.tenants.id))
    .where(eq(schema.memberships.userId, user.id));

  return {
    userId: user.id,
    email: user.email,
    isPlatformAdmin: user.isPlatformAdmin,
    memberships: rows.map((r) => ({ tenantId: r.tenantId, tenantSlug: r.tenantSlug, role: r.role, supplierId: r.supplierId })),
  };
}

/** userId'den Principal çözer (admin impersonation için). */
export async function principalByUserId(db: Database, userId: string): Promise<Principal | null> {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!user) return null;

  const rows = await db
    .select({
      tenantId: schema.memberships.tenantId,
      tenantSlug: schema.tenants.slug,
      role: schema.memberships.role,
      supplierId: schema.memberships.supplierId,
    })
    .from(schema.memberships)
    .innerJoin(schema.tenants, eq(schema.memberships.tenantId, schema.tenants.id))
    .where(eq(schema.memberships.userId, user.id));

  return {
    userId: user.id,
    email: user.email,
    isPlatformAdmin: user.isPlatformAdmin,
    memberships: rows.map((r) => ({ tenantId: r.tenantId, tenantSlug: r.tenantSlug, role: r.role, supplierId: r.supplierId })),
  };
}
