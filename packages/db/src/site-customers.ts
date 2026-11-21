// Sitelerdeki üye hesapların özeti (0199): eklenti /customers/activity → worker yazar; Müşteriler süzgeçleri okur.
import { and, eq, lt, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface SiteCustomerInput {
  email: string; wpUserId?: number | null; name?: string | null; phone?: string | null;
  registeredAt?: string | null; lastActiveAt?: string | null;
  cartCount?: number; cartTotal?: number; cartUpdatedAt?: string | null;
}

const ts = (v?: string | null) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };

/** Bir sayfa üyeyi yazar (aynı site+e-posta güncellenir). */
export async function upsertSiteCustomers(tenantId: string, channelId: string, rows: SiteCustomerInput[]): Promise<number> {
  const seen = new Set<string>();
  const vals = rows.flatMap((r) => {
    const email = (r.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@") || seen.has(email)) return [];
    seen.add(email);
    return [{
      tenantId, channelId, email,
      wpUserId: r.wpUserId ?? null, name: r.name?.trim() || null, phone: r.phone?.trim() || null,
      registeredAt: ts(r.registeredAt), lastActiveAt: ts(r.lastActiveAt),
      cartCount: Math.max(0, Math.trunc(r.cartCount ?? 0)), cartTotal: String(Math.max(0, Number(r.cartTotal ?? 0)) || 0),
      cartUpdatedAt: ts(r.cartUpdatedAt), syncedAt: new Date(),
    }];
  });
  if (!vals.length) return 0;
  await withTenant(tenantId, async (tx) => {
    const t = schema.siteCustomers;
    await tx.insert(t).values(vals).onConflictDoUpdate({
      target: [t.tenantId, t.channelId, t.email],
      set: {
        wpUserId: sql`excluded.wp_user_id`, name: sql`excluded.name`, phone: sql`excluded.phone`,
        registeredAt: sql`excluded.registered_at`, lastActiveAt: sql`excluded.last_active_at`,
        cartCount: sql`excluded.cart_count`, cartTotal: sql`excluded.cart_total`,
        cartUpdatedAt: sql`excluded.cart_updated_at`, syncedAt: sql`excluded.synced_at`,
      },
    });
  });
  return vals.length;
}

/** Tam tur bittikten sonra: bu turda görülmeyen (silinmiş) üyeleri kaldırır. */
export async function pruneSiteCustomers(tenantId: string, channelId: string, before: Date): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.siteCustomers;
    const r = await tx.delete(t).where(and(eq(t.tenantId, tenantId), eq(t.channelId, channelId), lt(t.syncedAt, before))).returning({ e: t.email });
    return r.length;
  });
}

/** Son eşitleme zamanı (Müşteriler sayfasında "son güncelleme"). */
export async function siteCustomersSyncedAt(tenantId: string): Promise<string | null> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`select max(synced_at) as m from site_customers`);
    const m = (r as unknown as { m: string | null }[])[0]?.m;
    return m ? new Date(m).toISOString() : null;
  });
}
