// Uyumlu ürünler — yapay zeka eşleştirmesi (0179): kategori haritası, cihaz tarama kayıtları, AI önerilerinin yazımı.
// AI önerileri compat_groups/compat_group_items'a source='ai' olarak yazılır; verilen kararlar (onay/ret) ve elle /
// kural kaynaklı kalemler HİÇ değiştirilmez. Reddedilen gruba yeni öneri eklenmez.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

const uuids = (ids: string[]) => sql`${`{${ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).join(",")}}`}::uuid[]`;
const texts = (xs: string[]) => sql`${`{${xs.map((x) => `"${x.replace(/["\\]/g, (c) => `\\${c}`)}"`).join(",")}}`}::text[]`;

export type CompatMapStatus = "suggested" | "approved" | "rejected";
export interface CompatMapRow {
  id: string; deviceCategory: string; supplyCategory: string; kindKey: string; label: string; reverseLabel: string;
  status: CompatMapStatus; source: string; deviceCount: number; supplyCount: number; updatedAt: Date;
}
export interface CompatMapInput { deviceCategory: string; supplyCategory: string; kindKey: string; label: string; reverseLabel: string }

/** Kategori yolları + çöpte olmayan kart sayıları (harita istemi ve elle ekleme seçicisi). */
export async function listCompatCategoryCounts(tenantId: string): Promise<{ path: string; count: number }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select category, count(*)::int n from master_stock_cards
      where deleted_at is null and coalesce(category, '') <> '' group by 1 order by 2 desc`)) as unknown as { category: string; n: number }[];
    return rows.map((r) => ({ path: String(r.category), count: Number(r.n) }));
  });
}

export async function listCompatCategoryMap(tenantId: string): Promise<CompatMapRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      with c as (select category, count(*)::int n from master_stock_cards where deleted_at is null group by 1)
      select m.id, m.device_category, m.supply_category, m.kind_key, m.label, m.reverse_label, m.status, m.source, m.updated_at,
             coalesce(d.n, 0) device_count, coalesce(s.n, 0) supply_count
      from compat_category_map m left join c d on d.category = m.device_category left join c s on s.category = m.supply_category
      order by m.device_category, m.supply_category`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id), deviceCategory: String(r.device_category), supplyCategory: String(r.supply_category), kindKey: String(r.kind_key),
      label: String(r.label), reverseLabel: String(r.reverse_label), status: r.status as CompatMapStatus, source: String(r.source),
      deviceCount: Number(r.device_count), supplyCount: Number(r.supply_count), updatedAt: new Date(r.updated_at as string),
    }));
  });
}

/** AI harita önerilerini ekle. Var olan çifte (onaylı / reddedilmiş / elle) dokunulmaz → kararlar korunur. */
export async function saveCompatMapSuggestions(tenantId: string, rows: CompatMapInput[]): Promise<{ added: number }> {
  if (!rows.length) return { added: 0 };
  return withTenant(tenantId, async (tx) => {
    let added = 0;
    for (const r of rows) {
      const res = (await tx.execute(sql`insert into compat_category_map (tenant_id, device_category, supply_category, kind_key, label, reverse_label, status, source)
        values (${tenantId}::uuid, ${r.deviceCategory}, ${r.supplyCategory}, ${r.kindKey}, ${r.label}, ${r.reverseLabel}, 'suggested', 'ai')
        on conflict (tenant_id, device_category, supply_category) do nothing returning 1`)) as unknown as unknown[];
      added += res.length;
    }
    return { added };
  });
}

/** Elle satır ekle (onaylı) ya da var olanı düzenle (id ile). Aynı çift varsa onu günceller. */
export async function upsertCompatMapRow(tenantId: string, r: CompatMapInput & { id?: string; status?: CompatMapStatus }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    if (r.id) {
      const res = (await tx.execute(sql`update compat_category_map set device_category = ${r.deviceCategory}, supply_category = ${r.supplyCategory},
        kind_key = ${r.kindKey}, label = ${r.label}, reverse_label = ${r.reverseLabel}, status = coalesce(${r.status ?? null}, status), updated_at = now()
        where id = ${r.id}::uuid returning id`)) as unknown as { id: string }[];
      if (!res[0]) throw new Error("Satır bulunamadı.");
      return { id: String(res[0].id) };
    }
    const res = (await tx.execute(sql`insert into compat_category_map (tenant_id, device_category, supply_category, kind_key, label, reverse_label, status, source)
      values (${tenantId}::uuid, ${r.deviceCategory}, ${r.supplyCategory}, ${r.kindKey}, ${r.label}, ${r.reverseLabel}, ${r.status ?? "approved"}, 'manual')
      on conflict (tenant_id, device_category, supply_category) do update set kind_key = excluded.kind_key, label = excluded.label,
        reverse_label = excluded.reverse_label, status = excluded.status, updated_at = now()
      returning id`)) as unknown as { id: string }[];
    return { id: String(res[0].id) };
  });
}

export async function setCompatMapStatus(tenantId: string, ids: string[], status: CompatMapStatus): Promise<number> {
  if (!ids.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = (await tx.execute(sql`update compat_category_map set status = ${status}, updated_at = now() where id = any(${uuids(ids)}) returning 1`)) as unknown as unknown[];
    return res.length;
  });
}

export async function deleteCompatMapRows(tenantId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = (await tx.execute(sql`delete from compat_category_map where id = any(${uuids(ids)}) returning 1`)) as unknown as unknown[];
    return res.length;
  });
}

export interface CompatAiCardRow { id: string; name: string; sku: string | null; brand: string | null; category: string | null }

/** Verilen kategorilerdeki çöpte olmayan kartlar (cihazlar ya da aday havuzu). */
export async function listCompatAiCards(tenantId: string, categories: string[]): Promise<CompatAiCardRow[]> {
  if (!categories.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select id, name, sku, brand, category from master_stock_cards
      where deleted_at is null and category = any(${texts(categories)}) order by id`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), name: String(r.name ?? ""), sku: (r.sku as string | null) ?? null, brand: (r.brand as string | null) ?? null, category: (r.category as string | null) ?? null }));
  });
}

export async function getCompatAiScanHashes(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < ids.length; i += 5000) {
      const rows = (await tx.execute(sql`select msc_id, input_hash from compat_ai_scans where msc_id = any(${uuids(ids.slice(i, i + 5000))})`)) as unknown as { msc_id: string; input_hash: string }[];
      for (const r of rows) out.set(String(r.msc_id), String(r.input_hash));
    }
  });
  return out;
}

export async function saveCompatAiScan(tenantId: string, s: { mscId: string; hash: string; picks: number; error?: string | null }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`insert into compat_ai_scans (tenant_id, msc_id, input_hash, picks, error, scanned_at)
      values (${tenantId}::uuid, ${s.mscId}::uuid, ${s.hash}, ${s.picks}, ${s.error ?? null}, now())
      on conflict (tenant_id, msc_id) do update set input_hash = excluded.input_hash, picks = excluded.picks, error = excluded.error, scanned_at = now()`);
  });
}

/** Bir cihazın bir türdeki AI önerilerini yaz. Grup yoksa açılır (source=ai, öneri). Karara bağlanmamış AI kalemleri
 *  yenilenir; artık önerilmeyen AI önerileri silinir; onay/ret almış ya da elle/kural kalemlerine dokunulmaz. */
export async function saveAiCompatGroup(tenantId: string, d: { anchorId: string; kind: string; label: string; reverseLabel: string; items: { targetId: string; score: number; reason: string }[] }): Promise<{ newItems: number; removed: number; skipped?: "rejected" }> {
  return withTenant(tenantId, async (tx) => {
    const items = d.items.filter((i) => i.targetId !== d.anchorId);
    if (items.length) {
      await tx.execute(sql`insert into compat_groups (tenant_id, anchor_msc_id, kind, label, reverse_label, status, source)
        values (${tenantId}::uuid, ${d.anchorId}::uuid, ${d.kind}, ${d.label}, ${d.reverseLabel}, 'suggested', 'ai')
        on conflict (tenant_id, anchor_msc_id, kind) do nothing`);
    }
    const [g] = (await tx.execute(sql`select id, status, source from compat_groups where anchor_msc_id = ${d.anchorId}::uuid and kind = ${d.kind}`)) as unknown as { id: string; status: string; source: string }[];
    if (!g) return { newItems: 0, removed: 0 };
    if (g.status === "rejected") return { newItems: 0, removed: 0, skipped: "rejected" };
    let newItems = 0;
    for (const it of items) {
      const res = (await tx.execute(sql`insert into compat_group_items (group_id, tenant_id, target_msc_id, status, source, score, reason)
        values (${g.id}::uuid, ${tenantId}::uuid, ${it.targetId}::uuid, 'suggested', 'ai', ${Math.round(it.score)}, ${it.reason.slice(0, 200)})
        on conflict (group_id, target_msc_id) do update set score = excluded.score, reason = excluded.reason, updated_at = now()
          where compat_group_items.status = 'suggested' and compat_group_items.source = 'ai'
        returning (xmax = 0) created`)) as unknown as { created: boolean }[];
      if (res[0]?.created) newItems++;
    }
    const keep = items.map((i) => i.targetId);
    const del = (await tx.execute(sql`delete from compat_group_items where group_id = ${g.id}::uuid and source = 'ai' and status = 'suggested'
      ${keep.length ? sql`and not (target_msc_id = any(${uuids(keep)}))` : sql``} returning 1`)) as unknown as unknown[];
    if (g.source === "ai" && g.status === "suggested") {
      await tx.execute(sql`delete from compat_groups g where g.id = ${g.id}::uuid and not exists (select 1 from compat_group_items i where i.group_id = g.id)`);
    }
    // Yeni öneri gelen grup listede öne çıksın (Onay bekleyen sıralaması updated_at).
    if (newItems) await tx.execute(sql`update compat_groups set updated_at = now() where id = ${g.id}::uuid`);
    return { newItems, removed: del.length };
  });
}

/** Gece otomatik tarama ayarı (İstanbul saati). Varsayılan açık, 04:00. */
export interface CompatAiSettings { auto: boolean; hour: number }
export const DEFAULT_COMPAT_AI_SETTINGS: CompatAiSettings = { auto: true, hour: 4 };
const cleanSettings = (raw: unknown): CompatAiSettings => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const h = Math.round(Number(r.hour));
  return { auto: typeof r.auto === "boolean" ? r.auto : DEFAULT_COMPAT_AI_SETTINGS.auto, hour: Number.isFinite(h) && h >= 0 && h <= 23 ? h : DEFAULT_COMPAT_AI_SETTINGS.hour };
};

export async function getCompatAiState(tenantId: string): Promise<{ settings: CompatAiSettings; lastRunAt: string | null; lastStats: Record<string, number>; scanned: number }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select settings, last_run_at, last_stats from compat_ai_state where tenant_id = ${tenantId}::uuid`)) as unknown as { settings: unknown; last_run_at: Date | null; last_stats: Record<string, number> }[];
    const [c] = (await tx.execute(sql`select count(*)::int n from compat_ai_scans`)) as unknown as { n: number }[];
    return { settings: cleanSettings(r?.settings), lastRunAt: r?.last_run_at ? new Date(r.last_run_at).toISOString() : null, lastStats: r?.last_stats ?? {}, scanned: Number(c?.n ?? 0) };
  });
}

export async function saveCompatAiSettings(tenantId: string, patch: Partial<CompatAiSettings>): Promise<CompatAiSettings> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select settings from compat_ai_state where tenant_id = ${tenantId}::uuid`)) as unknown as { settings: unknown }[];
    const next = cleanSettings({ ...cleanSettings(r?.settings), ...patch });
    await tx.execute(sql`insert into compat_ai_state (tenant_id, settings) values (${tenantId}::uuid, ${JSON.stringify(next)}::jsonb)
      on conflict (tenant_id) do update set settings = excluded.settings`);
    return next;
  });
}

export async function setCompatAiRun(tenantId: string, stats: Record<string, number>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`insert into compat_ai_state (tenant_id, last_run_at, last_stats) values (${tenantId}::uuid, now(), ${JSON.stringify(stats)}::jsonb)
      on conflict (tenant_id) do update set last_run_at = now(), last_stats = excluded.last_stats`);
  });
}

/** Worker cron (RLS-bypass): onaylı harita satırı olan hesaplar + ayarları. */
export async function listCompatAiTenantSettings(): Promise<{ tenantId: string; settings: CompatAiSettings }[]> {
  const rows = (await getDb().execute(sql`select distinct m.tenant_id, s.settings from compat_category_map m
    left join compat_ai_state s on s.tenant_id = m.tenant_id where m.status = 'approved'`)) as unknown as { tenant_id: string; settings: unknown }[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), settings: cleanSettings(r.settings) }));
}
