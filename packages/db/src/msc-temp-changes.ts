// Geçici toplu değişiklik (Yayınlanan Ürünler): koşula uyan yayınlı kartlarda alanları geçici değiştirir,
// ürün × alan bazında eski değeri saklar, alanı kilitler (XML/feed senkronu ezmesin), yayınları senkron kuyruğuna
// işaretler; "Geri Al" eski değerleri geri yazar. Hepsi set-tabanlı SQL (binlerce üründe tek tur).
import { sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";

export const TEMP_CHANGE_FIELDS = ["orderIncrement", "weight"] as const;
export type TempChangeField = (typeof TEMP_CHANGE_FIELDS)[number];
export const TEMP_COND_FIELDS = ["orderIncrement", "weight", "stock", "name", "sku", "barcode", "brand", "category", "supplier"] as const;
export type TempCondField = (typeof TEMP_COND_FIELDS)[number];
export const TEMP_COND_OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "not_contains", "starts_with", "ends_with", "empty", "not_empty", "in_list", "not_in_list"] as const;
export type TempCondOp = (typeof TEMP_COND_OPS)[number];
export interface TempCondition { field: TempCondField; operator: TempCondOp; value: string }
export interface TempScope { logic: "and" | "or"; conditions: TempCondition[]; channelId?: string | null }
export interface TempUpdate { field: TempChangeField; value: string }

const NUM: Record<string, SQL> = { orderIncrement: sql`coalesce(m.order_increment, 1)`, weight: sql`m.weight`, stock: sql`m.stock` };
const TXT: Record<string, SQL> = {
  name: sql`m.name`, sku: sql`m.sku`, barcode: sql`m.barcode`, brand: sql`m.brand`, category: sql`m.category`,
  supplier: sql`(select s.name from suppliers s where s.id = m.supplier_id)`,
};
const num = (v: string): number | null => { const n = Number(String(v ?? "").trim().replace(",", ".")); return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null; };
const like = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);
const list = (v: string) => String(v ?? "").split(/[,\n]/).map((x) => x.trim().toLocaleLowerCase("tr-TR")).filter(Boolean);

/** Tek koşul → SQL (yalnız beyaz-listeli alan/operatör; değerler parametre). Geçersiz koşul = false. */
export function tempConditionSql(c: TempCondition): SQL {
  const n = NUM[c.field], t = TXT[c.field];
  if (n) {
    if (c.operator === "empty") return sql`${n} is null`;
    if (c.operator === "not_empty") return sql`${n} is not null`;
    if (c.operator === "in_list" || c.operator === "not_in_list") {
      const vals = list(c.value).map(num).filter((x): x is number => x != null);
      if (!vals.length) return c.operator === "in_list" ? sql`false` : sql`true`;
      const inn = sql`${n} in (${sql.join(vals.map((x) => sql`${x}`), sql`, `)})`;
      return c.operator === "in_list" ? inn : sql`(${n} is null or not ${inn})`;
    }
    const v = num(c.value);
    if (v == null) return sql`false`;
    switch (c.operator) {
      case "eq": return sql`${n} = ${v}`; case "neq": return sql`(${n} is null or ${n} <> ${v})`;
      case "gt": return sql`${n} > ${v}`; case "gte": return sql`${n} >= ${v}`;
      case "lt": return sql`${n} < ${v}`; case "lte": return sql`${n} <= ${v}`;
      default: return sql`false`;
    }
  }
  if (t) {
    const col = sql`lower(coalesce(${t}, ''))`, v = String(c.value ?? "").trim().toLocaleLowerCase("tr-TR");
    switch (c.operator) {
      case "empty": return sql`coalesce(${t}, '') = ''`;
      case "not_empty": return sql`coalesce(${t}, '') <> ''`;
      case "eq": return sql`${col} = ${v}`; case "neq": return sql`${col} <> ${v}`;
      case "contains": return v ? sql`${col} like ${"%" + like(v) + "%"}` : sql`false`;
      case "not_contains": return v ? sql`${col} not like ${"%" + like(v) + "%"}` : sql`true`;
      case "starts_with": return v ? sql`${col} like ${like(v) + "%"}` : sql`false`;
      case "ends_with": return v ? sql`${col} like ${"%" + like(v)}` : sql`false`;
      case "in_list": { const l = list(c.value); return l.length ? sql`${col} in (${sql.join(l.map((x) => sql`${x}`), sql`, `)})` : sql`false`; }
      case "not_in_list": { const l = list(c.value); return l.length ? sql`${col} not in (${sql.join(l.map((x) => sql`${x}`), sql`, `)})` : sql`true`; }
      default: return sql`false`;
    }
  }
  return sql`false`;
}
/** Kapsam: silinmemiş + (seçili sitede / herhangi bir sitede) yayında olan kartlar + koşullar. */
export function tempScopeSql(scope: TempScope): SQL {
  const conds = (scope.conditions ?? []).filter((c) => (TEMP_COND_FIELDS as readonly string[]).includes(c.field) && (TEMP_COND_OPS as readonly string[]).includes(c.operator));
  const pub = scope.channelId
    ? sql`exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published' and p.channel_id = ${scope.channelId}::uuid)`
    : sql`exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published')`;
  const where = conds.length ? sql.join(conds.map(tempConditionSql), scope.logic === "or" ? sql` or ` : sql` and `) : sql`true`;
  return sql`m.deleted_at is null and ${pub} and (${where})`;
}

/** Yeni değer doğrulama: adet artışı tam sayı ≥ 1; ağırlık ≥ 0 sayı ya da boş (temizle). */
export function normalizeTempUpdates(updates: TempUpdate[]): { field: TempChangeField; value: string | null }[] | string {
  const out: { field: TempChangeField; value: string | null }[] = [];
  for (const u of updates) {
    if (!(TEMP_CHANGE_FIELDS as readonly string[]).includes(u.field) || out.some((x) => x.field === u.field)) continue;
    const raw = String(u.value ?? "").trim().replace(",", ".");
    if (u.field === "orderIncrement") {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 100000) return "Adet artış miktarı 1 veya daha büyük bir tam sayı olmalı.";
      out.push({ field: u.field, value: String(n) });
    } else {
      if (raw === "") { out.push({ field: u.field, value: null }); continue; }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 1e6) return "Ağırlık 0 veya daha büyük bir sayı olmalı.";
      out.push({ field: u.field, value: String(n) });
    }
  }
  return out.length ? out : "Değiştirilecek alan seçin.";
}

const COL: Record<TempChangeField, { cur: SQL; set: (v: SQL) => SQL; same: SQL }> = {
  orderIncrement: { cur: sql`coalesce(m.order_increment, 1)::text`, set: (v) => sql`order_increment = ${v}::int`, same: sql`coalesce(m.order_increment, 1) = nullif(i.new_value, '')::int` },
  weight: { cur: sql`m.weight::text`, set: (v) => sql`weight = ${v}::numeric`, same: sql`m.weight is not distinct from nullif(i.new_value, '')::numeric` },
};
const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));

export interface TempPreviewRow { id: string; name: string; sku: string | null; brand: string | null; orderIncrement: number; weight: number | null; stock: number; activeChange: string | null }
/** Önizleme: kapsama uyan kartlar (sayfalı) + toplam + başka aktif değişiklikte olanların sayısı. */
export async function previewTempChange(tenantId: string, scope: TempScope, q: { page: number; pageSize: number; search?: string }): Promise<{ total: number; inOther: number; filtered: number; rows: TempPreviewRow[] }> {
  return withTenant(tenantId, async (tx) => {
    const s = q.search?.trim().toLocaleLowerCase("tr-TR");
    const where = s ? sql`${tempScopeSql(scope)} and (lower(m.name) like ${"%" + like(s) + "%"} or lower(coalesce(m.sku,'')) like ${"%" + like(s) + "%"} or lower(coalesce(m.brand,'')) like ${"%" + like(s) + "%"})` : tempScopeSql(scope);
    const active = sql`(select c.name from msc_temp_change_items i join msc_temp_changes c on c.id = i.change_id where i.msc_id = m.id and i.reverted_at is null and c.status = 'active' limit 1)`;
    const [cnt] = rowsOf<{ n: number; o: number }>(await tx.execute(sql`select count(*)::int n, count(*) filter (where ${active} is not null)::int o from master_stock_cards m where ${tempScopeSql(scope)}`));
    const filtered = s ? Number(rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int n from master_stock_cards m where ${where}`))[0]?.n ?? 0) : Number(cnt?.n ?? 0);
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select m.id, m.name, m.sku, m.brand, coalesce(m.order_increment,1) oi, m.weight, m.stock, ${active} ac
      from master_stock_cards m where ${where} order by m.name limit ${Math.min(200, q.pageSize)} offset ${q.page * q.pageSize}`));
    return {
      total: Number(cnt?.n ?? 0), inOther: Number(cnt?.o ?? 0), filtered,
      rows: rows.map((r) => ({ id: String(r.id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, brand: (r.brand as string) ?? null, orderIncrement: Number(r.oi), weight: r.weight == null ? null : Number(r.weight), stock: Number(r.stock ?? 0), activeChange: (r.ac as string) ?? null })),
    };
  });
}

/** Mark: yayınlar senkron kuyruğuna + bekleyen alan(lar) (orderIncrement → _vst_min_qty, weight → Woo ağırlık). */
async function markPending(tx: Parameters<Parameters<typeof withTenant>[1]>[0], changeId: string, fields: TempChangeField[], onlyReverted: boolean): Promise<number> {
  const r = await tx.execute(sql`UPDATE msc_publications p SET pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now(),
      pending_fields = (select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements(coalesce(p.pending_fields, '[]'::jsonb) || ${JSON.stringify(fields)}::jsonb) e)
    WHERE p.status = 'published' AND p.woo_product_id IS NOT NULL
      AND p.msc_id IN (select i.msc_id from msc_temp_change_items i where i.change_id = ${changeId}::uuid ${onlyReverted ? sql`and i.reverted_at is not null` : sql``})
    RETURNING p.id`);
  return rowsOf(r).length;
}

/** Uygula: kayıt aç → (alan başına) değişecek kartları eski değerle kaydet → kartları güncelle + kilitle → yayınları işaretle.
 *  Zaten hedef değerde olanlar ve aynı alan için BAŞKA aktif değişiklikte olanlar atlanır (geri alma tutarlı kalsın). */
export async function applyTempChange(tenantId: string, input: { name: string; scope: TempScope; updates: { field: TempChangeField; value: string | null }[]; userId: string | null }): Promise<{ id: string; products: number; skippedOther: number; pubs: number }> {
  return withTenant(tenantId, async (tx) => {
    const [c] = rowsOf<{ id: string }>(await tx.execute(sql`insert into msc_temp_changes (tenant_id, name, scope, updates, created_by)
      values (${tenantId}::uuid, ${input.name}, ${JSON.stringify(input.scope)}::jsonb, ${JSON.stringify(input.updates)}::jsonb, ${input.userId}::uuid) returning id`));
    const id = String(c.id);
    const scope = tempScopeSql(input.scope);
    let skippedOther = 0;
    for (const u of input.updates) {
      const col = COL[u.field];
      const other = sql`exists (select 1 from msc_temp_change_items x join msc_temp_changes xc on xc.id = x.change_id where x.msc_id = m.id and x.field = ${u.field} and x.reverted_at is null and xc.status = 'active' and xc.id <> ${id}::uuid)`;
      const [sk] = rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int n from master_stock_cards m where ${scope} and ${other}`));
      skippedOther = Math.max(skippedOther, Number(sk?.n ?? 0));
      await tx.execute(sql`insert into msc_temp_change_items (change_id, tenant_id, msc_id, field, old_value, new_value, was_locked)
        select ${id}::uuid, ${tenantId}::uuid, m.id, ${u.field}, ${col.cur}, ${u.value}, coalesce(m.locked_fields, '[]'::jsonb) ? ${u.field}
        from master_stock_cards m
        where ${scope} and not ${other}
          and ${u.field === "weight" ? sql`m.weight is distinct from ${u.value}::numeric` : sql`coalesce(m.order_increment, 1) <> ${u.value}::int`}
        on conflict do nothing`);
      await tx.execute(sql`update master_stock_cards m set ${col.set(sql`${u.value}`)}, updated_at = now(),
          locked_fields = case when coalesce(m.locked_fields, '[]'::jsonb) ? ${u.field} then m.locked_fields else coalesce(m.locked_fields, '[]'::jsonb) || ${JSON.stringify([u.field])}::jsonb end
        from msc_temp_change_items i where i.change_id = ${id}::uuid and i.field = ${u.field} and i.msc_id = m.id`);
    }
    const [cnt] = rowsOf<{ n: number }>(await tx.execute(sql`select count(distinct msc_id)::int n from msc_temp_change_items where change_id = ${id}::uuid`));
    const products = Number(cnt?.n ?? 0);
    await tx.execute(sql`update msc_temp_changes set product_count = ${products} where id = ${id}::uuid`);
    const pubs = products ? await markPending(tx, id, input.updates.map((u) => u.field), false) : 0;
    return { id, products, skippedOther, pubs };
  });
}

/** Geri al: eski değerleri geri yaz (yalnız değer hâlâ bizim yazdığımızsa — arada elle değiştirildiyse dokunma),
 *  kilidi kaldır (değişiklikten önce kilitli değilse), yayınları işaretle. */
export async function revertTempChange(tenantId: string, id: string, userId: string | null): Promise<{ restored: number; skipped: number; pubs: number } | string> {
  return withTenant(tenantId, async (tx) => {
    const [c] = rowsOf<{ status: string; updates: { field: TempChangeField }[] }>(await tx.execute(sql`select status, updates from msc_temp_changes where id = ${id}::uuid for update`));
    if (!c) return "Kayıt bulunamadı.";
    if (c.status !== "active") return "Bu değişiklik zaten geri alınmış.";
    const fields = (c.updates ?? []).map((u) => u.field).filter((f): f is TempChangeField => f in COL);
    let restored = 0;
    for (const f of fields) {
      const col = COL[f];
      const r = await tx.execute(sql`update master_stock_cards m set ${col.set(sql`nullif(i.old_value, '')`)}, updated_at = now(),
          locked_fields = case when i.was_locked then m.locked_fields else coalesce(m.locked_fields, '[]'::jsonb) - ${f} end
        from msc_temp_change_items i
        where i.change_id = ${id}::uuid and i.field = ${f} and i.reverted_at is null and i.msc_id = m.id and m.deleted_at is null and ${col.same}
        returning m.id`);
      const ids = rowsOf<{ id: string }>(r).map((x) => String(x.id));
      restored += ids.length;
      if (ids.length) await tx.execute(sql`update msc_temp_change_items set reverted_at = now(), revert_note = null
        where change_id = ${id}::uuid and field = ${f} and msc_id in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)})`);
    }
    const skipped = rowsOf(await tx.execute(sql`update msc_temp_change_items set revert_note = 'Sonradan değiştirilmiş ya da ürün silinmiş — geri alınmadı'
      where change_id = ${id}::uuid and reverted_at is null returning 1`)).length;
    const pubs = restored ? await markPending(tx, id, fields, true) : 0;
    await tx.execute(sql`update msc_temp_changes set status = 'reverted', reverted_at = now(), reverted_by = ${userId}::uuid,
      revert_stats = ${JSON.stringify({ restored, skipped })}::jsonb where id = ${id}::uuid`);
    return { restored, skipped, pubs };
  });
}

export interface TempChangeRow {
  id: string; name: string; scope: TempScope; updates: { field: TempChangeField; value: string | null }[]; status: string;
  productCount: number; createdAt: string; revertedAt: string | null; revertStats: { restored?: number; skipped?: number } | null; createdBy: string | null;
}
export async function listTempChanges(tenantId: string): Promise<TempChangeRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select c.id, c.name, c.scope, c.updates, c.status, c.product_count, c.created_at, c.reverted_at, c.revert_stats,
        (select coalesce(u.name, u.email) from users u where u.id = c.created_by) created_by
      from msc_temp_changes c order by c.created_at desc limit 500`));
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), scope: r.scope as TempScope, updates: r.updates as TempChangeRow["updates"], status: String(r.status),
      productCount: Number(r.product_count ?? 0), createdAt: new Date(r.created_at as string).toISOString(), revertedAt: r.reverted_at ? new Date(r.reverted_at as string).toISOString() : null,
      revertStats: (r.revert_stats as TempChangeRow["revertStats"]) ?? null, createdBy: (r.created_by as string) ?? null }));
  });
}
export interface TempChangeItemRow { mscId: string; name: string; sku: string | null; field: string; oldValue: string | null; newValue: string | null; current: string | null; revertedAt: string | null; revertNote: string | null }
export async function listTempChangeItems(tenantId: string, changeId: string, q: { page: number; pageSize: number; search?: string }): Promise<{ total: number; rows: TempChangeItemRow[] }> {
  return withTenant(tenantId, async (tx) => {
    const s = q.search?.trim().toLocaleLowerCase("tr-TR");
    const where = sql`i.change_id = ${changeId}::uuid ${s ? sql`and (lower(m.name) like ${"%" + like(s) + "%"} or lower(coalesce(m.sku,'')) like ${"%" + like(s) + "%"})` : sql``}`;
    const [cnt] = rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int n from msc_temp_change_items i join master_stock_cards m on m.id = i.msc_id where ${where}`));
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select i.msc_id, m.name, m.sku, i.field, i.old_value, i.new_value, i.reverted_at, i.revert_note,
        case i.field when 'orderIncrement' then coalesce(m.order_increment,1)::text else m.weight::text end cur
      from msc_temp_change_items i join master_stock_cards m on m.id = i.msc_id where ${where} order by m.name, i.field limit ${Math.min(200, q.pageSize)} offset ${q.page * q.pageSize}`));
    return { total: Number(cnt?.n ?? 0), rows: rows.map((r) => ({ mscId: String(r.msc_id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, field: String(r.field),
      oldValue: (r.old_value as string) ?? null, newValue: (r.new_value as string) ?? null, current: (r.cur as string) ?? null,
      revertedAt: r.reverted_at ? new Date(r.reverted_at as string).toISOString() : null, revertNote: (r.revert_note as string) ?? null })) };
  });
}
