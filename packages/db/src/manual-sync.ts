import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

/**
 * FEED'SİZ ürünler (manuel + site-only devralınan) için periyodik push senkronu ayarı.
 * Kaynağı BİZİZ: fiyat/stok bizim sistemde tutulur, cron ile sitelere + pazaryerlerine gönderilir.
 * Ayar tenant.settings.manualSync altında (cron/enabled/lastRunAt) — migration gerektirmez.
 */
export interface ManualSyncSettings { cron: string | null; enabled: boolean; lastRunAt: string | null }
interface TenantSettingsShape { manualSync?: { cron?: string | null; enabled?: boolean; lastRunAt?: string | null } }

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

export async function getManualSyncSettings(tenantId: string): Promise<ManualSyncSettings> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const ms = ((row?.settings ?? {}) as TenantSettingsShape).manualSync ?? {};
    return { cron: ms.cron ?? null, enabled: !!ms.enabled, lastRunAt: ms.lastRunAt ?? null };
  });
}

export async function setManualSyncSettings(tenantId: string, patch: { cron: string | null; enabled: boolean }): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const cur = (row?.settings ?? {}) as TenantSettingsShape;
    const settings = { ...cur, manualSync: { cron: patch.cron, enabled: patch.enabled, lastRunAt: cur.manualSync?.lastRunAt ?? null } };
    await tx.update(schema.tenants).set({ settings, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
  });
}

/** WORKER (cross-tenant, RLS'siz): manuel senkronu AÇIK + geçerli cron'lu aktif tenant'lar. */
export async function listTenantsWithManualSync(): Promise<{ tenantId: string; cron: string; lastRunAt: Date | null }[]> {
  const db = getDb();
  const res = await db.execute(sql`
    select id as tenant_id,
           settings->'manualSync'->>'cron' as cron,
           settings->'manualSync'->>'lastRunAt' as last_run_at
    from tenants
    where status = 'active'
      and coalesce((settings->'manualSync'->>'enabled')::boolean, false) = true
      and coalesce(settings->'manualSync'->>'cron', '') not in ('', 'manual')
  `);
  return rowsOf(res).map((r) => ({
    tenantId: String(r.tenant_id),
    cron: String(r.cron),
    lastRunAt: r.last_run_at ? new Date(String(r.last_run_at)) : null,
  }));
}

/** WORKER: manuel senkron son çalışma zamanını işaretle (tekrar kuyruğa girmesin). */
export async function setManualSyncLastRun(tenantId: string, at: Date): Promise<void> {
  const db = getDb();
  await db.execute(sql`
    update tenants
    set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{manualSync,lastRunAt}', to_jsonb(${at.toISOString()}::text), true),
        updated_at = now()
    where id = ${tenantId}::uuid
  `);
}
