import { eq } from "drizzle-orm";
import { schema, type Database } from "@velocity/db";
import { verifyPassword } from "./password";
import type { Principal } from "./types";

/** Verify email+password against the DB. Returns a Principal (with memberships)
 * or null. Uses the admin db handle: users/memberships/tenants are read across
 * tenants here because this runs before a tenant context exists. */
export async function authenticate(
  db: Database,
  email: string,
  password: string,
): Promise<Principal | null> {
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user || !user.passwordHash) return null;
  if (!(await verifyPassword(user.passwordHash, password))) return null;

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
