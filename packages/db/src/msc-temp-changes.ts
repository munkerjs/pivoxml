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

/** Düzenlemede: bu değişiklikteki ürünler için alan değeri DEĞİŞİKLİK ÖNCESİ (eski) değerden okunur — yoksa
 *  "adet artışı > 1" kuralı, kendi yazdığımız 1 yüzünden hiçbir ürüne uymaz ve hepsi kapsamdan düşerdi. */
function numExpr(field: string, changeId?: string): SQL | undefined {
  if (!changeId || (field !== "orderIncrement" && field !== "weight")) return NUM[field];
  const old = sql`(select nullif(x.old_value, '')::numeric from msc_temp_change_items x where x.change_id = ${changeId}::uuid and x.msc_id = m.id and x.field = ${field} and x.reverted_at is null)`;
  const has = sql`exists (select 1 from msc_temp_change_items x where x.change_id = ${changeId}::uuid and x.msc_id = m.id and x.field = ${field} and x.reverted_at is null)`;
  return sql`(case when ${has} then ${old} else ${NUM[field]} end)`;
}
/** Tek koşul → SQL (yalnız beyaz-listeli alan/operatör; değerler parametre). Geçersiz koşul = false. */
export function tempConditionSql(c: TempCondition, changeId?: string): SQL {
  const n = numExpr(c.field, changeId), t = TXT[c.field];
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
export function tempScopeSql(scope: TempScope, changeId?: string): SQL {
  const conds = (scope.conditions ?? []).filter((c) => (TEMP_COND_FIELDS as readonly string[]).includes(c.field) && (TEMP_COND_OPS as readonly string[]).includes(c.operator));
  const pub = scope.channelId
    ? sql`exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published' and p.channel_id = ${scope.channelId}::uuid)`
    : sql`exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published')`;
  const where = conds.length ? sql.join(conds.map((c) => tempConditionSql(c, changeId)), scope.logic === "or" ? sql` or ` : sql` and `) : sql`true`;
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

const COL: Record<TempChangeField, { cur: SQL; set: (v: SQL) => SQL; same: SQL; diff: (v: string | null) => SQL }> = {
  orderIncrement: {
    cur: sql`coalesce(m.order_increment, 1)::text`, set: (v) => sql`order_increment = ${v}::int`,
    same: sql`coalesce(m.order_increment, 1) = nullif(i.new_value, '')::int`, diff: (v) => sql`coalesce(m.order_increment, 1) <> ${v}::int`,
  },
  weight: {
    cur: sql`m.weight::text`, set: (v) => sql`weight = ${v}::numeric`,
    same: sql`m.weight is not distinct from nullif(i.new_value, '')::numeric`, diff: (v) => sql`m.weight is distinct from ${v}::numeric`,
  },
};
const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];
const idArr = (ids: string[]) => sql`${"{" + ids.join(",") + "}"}::uuid[]`;

/** Kapsama yeni giren kartları kaydet (eski değer + önceki kilit) ve alanı yaz + kilitle. Aynı alan için bu değişiklikte
 *  zaten aktif olanlar, başka aktif değişiklikte olanlar ve zaten hedef değerde olanlar atlanır. → değişen kart id'leri. */
async function applyField(tx: Tx, tenantId: string, id: string, scope: SQL, f: TempChangeField, value: string | null): Promise<string[]> {
  const col = COL[f];
  const r = await tx.execute(sql`with ins as (
      insert into msc_temp_change_items (change_id, tenant_id, msc_id, field, old_value, new_value, was_locked)
      select ${id}::uuid, ${tenantId}::uuid, m.id, ${f}, ${col.cur}, ${value}, coalesce(m.locked_fields, '[]'::jsonb) ? ${f}
      from master_stock_cards m
      where ${scope} and ${col.diff(value)}
        and not exists (select 1 from msc_temp_change_items y where y.change_id = ${id}::uuid and y.msc_id = m.id and y.field = ${f} and y.reverted_at is null)
        and not exists (select 1 from msc_temp_change_items x join msc_temp_changes xc on xc.id = x.change_id where x.msc_id = m.id and x.field = ${f} and x.reverted_at is null and xc.status = 'active' and xc.id <> ${id}::uuid)
      on conflict (change_id, msc_id, field) do update set old_value = excluded.old_value, new_value = excluded.new_value, was_locked = excluded.was_locked, reverted_at = null, revert_note = null
      returning msc_id)
    update master_stock_cards m set ${col.set(sql`${value}`)}, updated_at = now(),
      locked_fields = case when coalesce(m.locked_fields, '[]'::jsonb) ? ${f} then m.locked_fields else coalesce(m.locked_fields, '[]'::jsonb) || ${JSON.stringify([f])}::jsonb end
    from ins where m.id = ins.msc_id returning m.id`);
  return rowsOf<{ id: string }>(r).map((x) => String(x.id));
}
/** Aktif kayıtların eski değerini geri yaz (yalnız değer hâlâ bizim yazdığımızsa), kilidi önceden yoksa kaldır,
 *  kaydı geri alındı işaretle. extra: ek kart koşulu (ör. "artık kapsamda değil"). → geri yazılan kart id'leri. */
async function revertField(tx: Tx, id: string, f: TempChangeField, extra: SQL, note: string | null): Promise<string[]> {
  const col = COL[f];
  const r = await tx.execute(sql`with r as (
      update master_stock_cards m set ${col.set(sql`nullif(i.old_value, '')`)}, updated_at = now(),
        locked_fields = case when i.was_locked then m.locked_fields else coalesce(m.locked_fields, '[]'::jsonb) - ${f} end
      from msc_temp_change_items i
      where i.change_id = ${id}::uuid and i.field = ${f} and i.reverted_at is null and i.msc_id = m.id and m.deleted_at is null and ${col.same} and ${extra}
      returning m.id)
    update msc_temp_change_items set reverted_at = now(), revert_note = ${note}
    where change_id = ${id}::uuid and field = ${f} and msc_id in (select id from r) returning msc_id`);
  return rowsOf<{ msc_id: string }>(r).map((x) => String(x.msc_id));
}
/** Yeni değeri, değişiklikteki aktif kartlara yaz (yalnız değer hâlâ önceki yeni değerimizse). → değişen kart id'leri. */
async function retargetField(tx: Tx, id: string, f: TempChangeField, value: string | null): Promise<string[]> {
  const col = COL[f];
  const r = await tx.execute(sql`with ch as (
      update master_stock_cards m set ${col.set(sql`${value}`)}, updated_at = now()
      from msc_temp_change_items i
      where i.change_id = ${id}::uuid and i.field = ${f} and i.reverted_at is null and i.msc_id = m.id and ${col.same} and ${col.diff(value)}
      returning m.id)
    update msc_temp_change_items set new_value = ${value}
    where change_id = ${id}::uuid and field = ${f} and reverted_at is null and msc_id in (select id from ch) returning msc_id`);
  return rowsOf<{ msc_id: string }>(r).map((x) => String(x.msc_id));
}
/** Yayınlar senkron kuyruğuna + bekleyen alan(lar) (orderIncrement → _vst_min_qty, weight → Woo ağırlık). */
async function markPendingIds(tx: Tx, ids: string[], fields: TempChangeField[]): Promise<number> {
  if (!ids.length || !fields.length) return 0;
  let n = 0;
  for (let k = 0; k < ids.length; k += 5000) {
    const r = await tx.execute(sql`UPDATE msc_publications p SET pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now(),
        pending_fields = (select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements(coalesce(p.pending_fields, '[]'::jsonb) || ${JSON.stringify(fields)}::jsonb) e)
      WHERE p.status = 'published' AND p.woo_product_id IS NOT NULL AND p.msc_id = any(${idArr(ids.slice(k, k + 5000))})
      RETURNING p.id`);
    n += rowsOf(r).length;
  }
  return n;
}
async function refreshCount(tx: Tx, id: string): Promise<number> {
  const [cnt] = rowsOf<{ n: number }>(await tx.execute(sql`select count(distinct msc_id)::int n from msc_temp_change_items where change_id = ${id}::uuid and reverted_at is null`));
  const n = Number(cnt?.n ?? 0);
  await tx.execute(sql`update msc_temp_changes set product_count = ${n} where id = ${id}::uuid`);
  return n;
}
async function countOther(tx: Tx, id: string, scope: SQL, fields: TempChangeField[]): Promise<number> {
  let skipped = 0;
  for (const f of fields) {
    const [sk] = rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int n from master_stock_cards m where ${scope}
      and exists (select 1 from msc_temp_change_items x join msc_temp_changes xc on xc.id = x.change_id where x.msc_id = m.id and x.field = ${f} and x.reverted_at is null and xc.status = 'active' and xc.id <> ${id}::uuid)`));
    skipped = Math.max(skipped, Number(sk?.n ?? 0));
  }
  return skipped;
}

export interface TempPreviewRow { id: string; name: string; sku: string | null; brand: string | null; orderIncrement: number; weight: number | null; stock: number; activeChange: string | null }
/** Önizleme: kapsama uyan kartlar (sayfalı) + toplam + başka aktif değişiklikte olanların sayısı. */
export async function previewTempChange(tenantId: string, scope: TempScope, q: { page: number; pageSize: number; search?: string; changeId?: string }): Promise<{ total: number; inOther: number; filtered: number; rows: TempPreviewRow[] }> {
  return withTenant(tenantId, async (tx) => {
    const s = q.search?.trim().toLocaleLowerCase("tr-TR");
    const sc = tempScopeSql(scope, q.changeId);
    const where = s ? sql`${sc} and (lower(m.name) like ${"%" + like(s) + "%"} or lower(coalesce(m.sku,'')) like ${"%" + like(s) + "%"} or lower(coalesce(m.brand,'')) like ${"%" + like(s) + "%"})` : sc;
    const active = sql`(select c.name from msc_temp_change_items i join msc_temp_changes c on c.id = i.change_id where i.msc_id = m.id and i.reverted_at is null and c.status = 'active' ${q.changeId ? sql`and c.id <> ${q.changeId}::uuid` : sql``} limit 1)`;
    const [cnt] = rowsOf<{ n: number; o: number }>(await tx.execute(sql`select count(*)::int n, count(*) filter (where ${active} is not null)::int o from master_stock_cards m where ${sc}`));
    const filtered = s ? Number(rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int n from master_stock_cards m where ${where}`))[0]?.n ?? 0) : Number(cnt?.n ?? 0);
    const oiX = numExpr("orderIncrement", q.changeId)!, wX = numExpr("weight", q.changeId)!;
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select m.id, m.name, m.sku, m.brand, ${oiX} oi, ${wX} weight, m.stock, ${active} ac
      from master_stock_cards m where ${where} order by m.name limit ${Math.min(1000, q.pageSize)} offset ${q.page * q.pageSize}`));
    return {
      total: Number(cnt?.n ?? 0), inOther: Number(cnt?.o ?? 0), filtered,
      rows: rows.map((r) => ({ id: String(r.id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, brand: (r.brand as string) ?? null, orderIncrement: Number(r.oi), weight: r.weight == null ? null : Number(r.weight), stock: Number(r.stock ?? 0), activeChange: (r.ac as string) ?? null })),
    };
  });
}

/** Uygula: kayıt aç → (alan başına) değişecek kartları eski değerle kaydet → kartları güncelle + kilitle → yayınları işaretle.
 *  Zaten hedef değerde olanlar ve aynı alan için BAŞKA aktif değişiklikte olanlar atlanır (geri alma tutarlı kalsın). */
export async function applyTempChange(tenantId: string, input: { name: string; scope: TempScope; updates: { field: TempChangeField; value: string | null }[]; userId: string | null }): Promise<{ id: string; products: number; skippedOther: number; pubs: number }> {
  return withTenant(tenantId, async (tx) => {
    const [c] = rowsOf<{ id: string }>(await tx.execute(sql`insert into msc_temp_changes (tenant_id, name, scope, updates, created_by)
      values (${tenantId}::uuid, ${input.name}, ${JSON.stringify(input.scope)}::jsonb, ${JSON.stringify(input.updates)}::jsonb, ${input.userId}::uuid) returning id`));
    const id = String(c.id);
    const scope = tempScopeSql(input.scope);
    const fields = input.updates.map((u) => u.field);
    const skippedOther = await countOther(tx, id, scope, fields);
    const touched = new Set<string>();
    for (const u of input.updates) for (const m of await applyField(tx, tenantId, id, scope, u.field, u.value)) touched.add(m);
    const products = await refreshCount(tx, id);
    const pubs = await markPendingIds(tx, [...touched], fields);
    return { id, products, skippedOther, pubs };
  });
}

/** Düzenle (aktif değişiklik): ad / kapsam / alanlar / değerler. Kapsamdan çıkan ve kaldırılan alanlar geri alınır,
 *  değeri değişen alanlar yeniden yazılır, kapsama yeni girenler uygulanır. Kural, değişiklikteki kartlar için
 *  ESKİ değerlerle değerlendirilir. */
export async function updateTempChange(tenantId: string, id: string, input: { name: string; scope: TempScope; updates: { field: TempChangeField; value: string | null }[] }): Promise<{ added: number; updated: number; removed: number; products: number; skippedOther: number; pubs: number } | string> {
  return withTenant(tenantId, async (tx) => {
    const [c] = rowsOf<{ status: string; updates: { field: TempChangeField; value: string | null }[] }>(await tx.execute(sql`select status, updates from msc_temp_changes where id = ${id}::uuid for update`));
    if (!c) return "Kayıt bulunamadı.";
    if (c.status !== "active") return "Geri alınmış değişiklik düzenlenemez.";
    const oldU = new Map((c.updates ?? []).map((u) => [u.field, u.value]));
    const newU = new Map(input.updates.map((u) => [u.field, u.value]));
    const scope = tempScopeSql(input.scope, id);
    const touched = new Set<string>();
    let added = 0, updated = 0, removed = 0;
    // 1) Kaldırılan alanlar → o alanın tüm aktif kayıtlarını geri al.
    for (const f of [...oldU.keys()].filter((f) => !newU.has(f) && f in COL)) {
      const ids = await revertField(tx, id, f, sql`true`, "Alan değişiklikten çıkarıldı — geri alındı");
      ids.forEach((m) => touched.add(m)); removed += ids.length;
    }
    // 2) Kapsamdan çıkan kartlar → geri al (kural eski değerlerle değerlendirilir).
    for (const f of [...newU.keys()].filter((f) => oldU.has(f))) {
      const ids = await revertField(tx, id, f, sql`not (${scope})`, "Kapsamdan çıktı — geri alındı");
      ids.forEach((m) => touched.add(m)); removed += ids.length;
    }
    // 3) Değeri değişen alanlar → kalan aktif kartlara yeni değeri yaz.
    for (const [f, v] of newU) if (oldU.has(f) && oldU.get(f) !== v) {
      const ids = await retargetField(tx, id, f, v);
      ids.forEach((m) => touched.add(m)); updated += ids.length;
    }
    // 4) Kapsama yeni girenler (ve yeni eklenen alanlar) → uygula.
    for (const [f, v] of newU) {
      const ids = await applyField(tx, tenantId, id, scope, f, v);
      ids.forEach((m) => touched.add(m)); added += ids.length;
    }
    const skippedOther = await countOther(tx, id, scope, [...newU.keys()]);
    await tx.execute(sql`update msc_temp_changes set name = ${input.name}, scope = ${JSON.stringify(input.scope)}::jsonb, updates = ${JSON.stringify(input.updates)}::jsonb where id = ${id}::uuid`);
    const products = await refreshCount(tx, id);
    const pubs = await markPendingIds(tx, [...touched], [...new Set([...oldU.keys(), ...newU.keys()])] as TempChangeField[]);
    return { added, updated, removed, products, skippedOther, pubs };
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
    const touched = new Set<string>();
    let restored = 0;
    for (const f of fields) {
      const ids = await revertField(tx, id, f, sql`true`, null);
      restored += ids.length; ids.forEach((m) => touched.add(m));
    }
    const skipped = rowsOf(await tx.execute(sql`update msc_temp_change_items set revert_note = 'Sonradan değiştirilmiş ya da ürün silinmiş — geri alınmadı (kilit korundu)'
      where change_id = ${id}::uuid and reverted_at is null returning 1`)).length;
    const pubs = await markPendingIds(tx, [...touched], fields);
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
      from msc_temp_change_items i join master_stock_cards m on m.id = i.msc_id where ${where} order by m.name, i.field limit ${Math.min(1000, q.pageSize)} offset ${q.page * q.pageSize}`));
    return { total: Number(cnt?.n ?? 0), rows: rows.map((r) => ({ mscId: String(r.msc_id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, field: String(r.field),
      oldValue: (r.old_value as string) ?? null, newValue: (r.new_value as string) ?? null, current: (r.cur as string) ?? null,
      revertedAt: r.reverted_at ? new Date(r.reverted_at as string).toISOString() : null, revertNote: (r.revert_note as string) ?? null })) };
  });
}
