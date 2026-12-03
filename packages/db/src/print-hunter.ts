// 3D Baskı Avcısı (Pazarlama > /marketing/print-hunter, 0220): kaynak ürünler (sipariş havuzunda satılan kartlar +
// sepet birlikteliği) ve AI fikirlerinin kaydı. Yalnız okur/yazar; AI ve hesap mantığı apps/web lib/printHunter.
import { and, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
const REAL = sql.raw(`o.normalized_status in ('processing','shipped','delivered')`);
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export interface HunterSourceRow {
  mscId: string; name: string; category: string | null; brand: string | null; image: string | null;
  units: number; orders: number; lastSoldAt: string | null; ideas: number;
}

/** Son `days` günde satılan kartlar (gerçekleşen sipariş, karta bağlı kalem). Baskılı kartlar (print_source dolu) kaynak olmaz. */
export async function listHunterSources(tenantId: string, q: { days?: number; search?: string; limit?: number } = {}): Promise<HunterSourceRow[]> {
  const days = Math.min(Math.max(Math.floor(q.days ?? 90), 7), 730);
  const limit = Math.min(Math.max(Math.floor(q.limit ?? 200), 1), 500);
  const s = (q.search ?? "").trim();
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      with g as (
        select oi.msc_id, sum(oi.quantity)::int units, count(distinct o.id)::int orders, max(o.order_date) last_sold_at
        from order_items oi join orders o on o.id = oi.order_id
        where oi.msc_id is not null and ${REAL} and o.order_date >= now() - make_interval(days => ${days})
        group by 1
      )
      select m.id, m.name, m.category, m.brand, m.images ->> 0 image, g.units, g.orders, g.last_sold_at,
        (select count(*) from print_hunter_ideas i where i.source_msc_ids @> array[m.id])::int ideas
      from g join master_stock_cards m on m.id = g.msc_id
      where m.deleted_at is null and m.print_source is null
        ${s ? sql`and (m.name ilike ${"%" + s + "%"} or m.category ilike ${"%" + s + "%"} or m.brand ilike ${"%" + s + "%"})` : sql``}
      order by g.units desc, g.orders desc, m.name
      limit ${limit}`));
    return rows.map((r) => ({
      mscId: String(r.id), name: String(r.name ?? "—"), category: (r.category as string) ?? null, brand: (r.brand as string) ?? null,
      image: (r.image as string) ?? null, units: Number(r.units) || 0, orders: Number(r.orders) || 0,
      lastSoldAt: r.last_sold_at ? new Date(r.last_sold_at as string).toISOString() : null, ideas: Number(r.ideas) || 0,
    }));
  });
}

/** Satılmamış olsa da elle kaynak seçmek için kart araması (çöpte olmayan, baskılı olmayan). */
export async function searchHunterCards(tenantId: string, search: string): Promise<HunterSourceRow[]> {
  const s = search.trim();
  if (s.length < 2) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select m.id, m.name, m.category, m.brand, m.images ->> 0 image,
        (select count(*) from print_hunter_ideas i where i.source_msc_ids @> array[m.id])::int ideas
      from master_stock_cards m
      where m.deleted_at is null and m.print_source is null and (m.name ilike ${"%" + s + "%"} or m.sku = ${s} or m.barcode = ${s})
      order by m.name limit 30`));
    return rows.map((r) => ({
      mscId: String(r.id), name: String(r.name ?? "—"), category: (r.category as string) ?? null, brand: (r.brand as string) ?? null,
      image: (r.image as string) ?? null, units: 0, orders: 0, lastSoldAt: null, ideas: Number(r.ideas) || 0,
    }));
  });
}

export interface HunterSourceDetail {
  mscId: string; name: string; category: string | null; brand: string | null; description: string;
  units: number; coBought: string[];
}

/** AI girdisi: seçili kartlar + kısa açıklama + son 365 günde aynı siparişte en çok birlikte alınan ürün adları (≤8). */
export async function getHunterSourceDetails(tenantId: string, mscIds: string[]): Promise<HunterSourceDetail[]> {
  const ids = [...new Set(mscIds.filter(isUuid))].slice(0, 20);
  if (!ids.length) return [];
  const idArr = sql`array[${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}]`;
  return withTenant(tenantId, async (tx) => {
    const cards = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select m.id, m.name, m.category, m.brand, left(regexp_replace(coalesce(m.short_description, m.long_description, ''), '<[^>]+>', ' ', 'g'), 400) descr,
        (select coalesce(sum(oi.quantity), 0) from order_items oi join orders o on o.id = oi.order_id where oi.msc_id = m.id and ${REAL})::int units
      from master_stock_cards m where m.id = any(${idArr}) and m.deleted_at is null`));
    const co = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      with mine as (
        select distinct oi.order_id, oi.msc_id src from order_items oi join orders o on o.id = oi.order_id
        where oi.msc_id = any(${idArr}) and ${REAL} and o.order_date >= now() - interval '365 days'
      ), other as (
        select mine.src, coalesce(nullif(m.name, ''), oi.product_name) name, count(*)::int n
        from mine join order_items oi on oi.order_id = mine.order_id and oi.msc_id is distinct from mine.src
        left join master_stock_cards m on m.id = oi.msc_id
        group by 1, 2
      )
      select src, name, n from (select other.*, row_number() over (partition by src order by n desc, name) rn from other where name is not null) x
      where rn <= 8`));
    const coMap = new Map<string, string[]>();
    for (const r of co) { const k = String(r.src); coMap.set(k, [...(coMap.get(k) ?? []), String(r.name).slice(0, 120)]); }
    return cards.map((r) => ({
      mscId: String(r.id), name: String(r.name ?? ""), category: (r.category as string) ?? null, brand: (r.brand as string) ?? null,
      description: String(r.descr ?? "").replace(/\s+/g, " ").trim(), units: Number(r.units) || 0, coBought: coMap.get(String(r.id)) ?? [],
    }));
  });
}

export type HunterIdeaStatus = "new" | "saved" | "rejected" | "created";
export interface HunterIdeaRow {
  id: string; sourceMscIds: string[]; sourceNames: string[]; title: string; status: HunterIdeaStatus; data: Record<string, unknown>;
  modelUrl: string | null; createdMscId: string | null; createdMscName: string | null; createdAt: string;
}

export async function insertHunterIdeas(tenantId: string, rows: { sourceMscIds: string[]; title: string; data: Record<string, unknown> }[]): Promise<number> {
  const clean = rows.map((r) => ({ tenantId, sourceMscIds: r.sourceMscIds.filter(isUuid), title: r.title.slice(0, 200), data: r.data })).filter((r) => r.title);
  if (!clean.length) return 0;
  return withTenant(tenantId, async (tx) => (await tx.insert(schema.printHunterIdeas).values(clean).returning({ id: schema.printHunterIdeas.id })).length);
}

/** Fikirler (en yeni önce). status verilmezse reddedilenler hariç hepsi. */
export async function listHunterIdeas(tenantId: string, q: { status?: HunterIdeaStatus | "all"; sourceMscId?: string } = {}): Promise<HunterIdeaRow[]> {
  return withTenant(tenantId, async (tx) => {
    const st = q.status ?? "active";
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select i.id, i.source_msc_ids, i.title, i.status, i.data, i.model_url, i.created_msc_id, i.created_at, c.name created_name,
        (select array_agg(m.name order by m.name) from master_stock_cards m where m.id = any(i.source_msc_ids)) source_names
      from print_hunter_ideas i left join master_stock_cards c on c.id = i.created_msc_id
      where true
        ${st === "active" ? sql`and i.status <> 'rejected'` : st === "all" ? sql`` : sql`and i.status = ${st}`}
        ${isUuid(q.sourceMscId) ? sql`and i.source_msc_ids @> array[${q.sourceMscId}::uuid]` : sql``}
      order by (i.status = 'saved') desc, i.created_at desc
      limit 500`));
    return rows.map((r) => ({
      id: String(r.id), sourceMscIds: ((r.source_msc_ids as string[]) ?? []).map(String), sourceNames: ((r.source_names as string[]) ?? []).map(String),
      title: String(r.title), status: String(r.status) as HunterIdeaStatus, data: (r.data as Record<string, unknown>) ?? {},
      modelUrl: (r.model_url as string) ?? null, createdMscId: (r.created_msc_id as string) ?? null, createdMscName: (r.created_name as string) ?? null,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  });
}

export async function getHunterIdea(tenantId: string, id: string): Promise<{ id: string; sourceMscIds: string[]; title: string; status: HunterIdeaStatus; data: Record<string, unknown>; modelUrl: string | null; createdMscId: string | null } | null> {
  if (!isUuid(id)) return null;
  return withTenant(tenantId, async (tx) => {
    const t = schema.printHunterIdeas;
    const [r] = await tx.select().from(t).where(and(eq(t.tenantId, tenantId), eq(t.id, id))).limit(1);
    return r ? { id: r.id, sourceMscIds: r.sourceMscIds ?? [], title: r.title, status: r.status as HunterIdeaStatus, data: (r.data as Record<string, unknown>) ?? {}, modelUrl: r.modelUrl, createdMscId: r.createdMscId } : null;
  });
}

/** Var olan (reddedilmemiş) fikir başlıkları — AI aynı fikri tekrar önermesin. */
export async function listHunterIdeaTitles(tenantId: string, mscIds: string[]): Promise<string[]> {
  const ids = mscIds.filter(isUuid);
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<{ title: string }>(await tx.execute(sql`
      select title from print_hunter_ideas where source_msc_ids && array[${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}]
      order by created_at desc limit 200`));
    return rows.map((r) => r.title);
  });
}

export async function updateHunterIdeas(tenantId: string, ids: string[], patch: { status?: HunterIdeaStatus; modelUrl?: string | null; createdMscId?: string | null }): Promise<number> {
  const clean = ids.filter(isUuid);
  if (!clean.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const t = schema.printHunterIdeas;
    const set: Partial<typeof t.$inferInsert> = { updatedAt: new Date() };
    if (patch.status) set.status = patch.status;
    if (patch.modelUrl !== undefined) set.modelUrl = patch.modelUrl;
    if (patch.createdMscId !== undefined) set.createdMscId = patch.createdMscId;
    return (await tx.update(t).set(set).where(and(eq(t.tenantId, tenantId), inArray(t.id, clean))).returning({ id: t.id })).length;
  });
}

export async function deleteHunterIdeas(tenantId: string, ids: string[]): Promise<number> {
  const clean = ids.filter(isUuid);
  if (!clean.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const t = schema.printHunterIdeas;
    return (await tx.delete(t).where(and(eq(t.tenantId, tenantId), inArray(t.id, clean))).returning({ id: t.id })).length;
  });
}

// ── Ayarlar: tenants.settings.printHunter (doğrulama apps/web lib/printHunter/core.ts normalizeHunterSettings) ──
export async function getPrintHunterSettingsRaw(tenantId: string): Promise<unknown> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ v: sql<unknown>`${schema.tenants.settings}->'printHunter'` }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return row?.v ?? null;
  });
}
export async function setPrintHunterSettingsRaw(tenantId: string, value: unknown): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.tenants)
      .set({ settings: sql`jsonb_set(coalesce(${schema.tenants.settings}, '{}'::jsonb), '{printHunter}', ${JSON.stringify(value)}::jsonb, true)`, updatedAt: new Date() })
      .where(eq(schema.tenants.id, tenantId));
  });
}

