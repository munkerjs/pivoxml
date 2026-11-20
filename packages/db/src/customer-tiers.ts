// Kurumsal müşteri tipleri: tanım + e-posta atamaları tenants.settings.customerTiers (jsonb) — migration gerektirmez.
// Doğrulama/normalleştirme çağıranda (apps/web lib/customers/tiers.ts); burada yalnız okuma/yazma.
import { eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export async function getCustomerTiersRaw(tenantId: string): Promise<unknown> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ v: sql<unknown>`${schema.tenants.settings}->'customerTiers'` }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return row?.v ?? null;
  });
}

export async function setCustomerTiersRaw(tenantId: string, value: unknown): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.tenants)
      .set({ settings: sql`jsonb_set(coalesce(${schema.tenants.settings}, '{}'::jsonb), '{customerTiers}', ${JSON.stringify(value)}::jsonb, true)`, updatedAt: new Date() })
      .where(eq(schema.tenants.id, tenantId));
  });
}
