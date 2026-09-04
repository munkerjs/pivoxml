// Dışa Aktar (XML feed): seçilen MSC'lerden marjlı + kura duyarlı XML üretimi için CRUD.
// XML'in kendisi web katmanında üretilir (lib/exportFeeds) — burada veri + saklama var.
import { randomBytes } from "crypto";
import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { getDb, withTenant, type Database } from "./client";
import * as schema from "./schema";
import type { ExportRules, ExportRuleCondition } from "./schema/export-feeds";

export type { ExportRules, ExportRuleCondition } from "./schema/export-feeds";
export type ExportCurrency = "TRY" | "USD" | "EUR" | "GBP";
export const EXPORT_RULE_MAX = 20000; // kural eşleşmesi üst sınırı — aşımda üretim tarafı uyarır
export interface ExportField { tag: string; source: string; adjustType?: "discount" | "markup"; adjustPct?: number; discountPct?: number }

export interface ExportFeedRow {
  id: string; tenantId: string; name: string; isActive: boolean;
  currency: ExportCurrency; cronExpr: string; fields: ExportField[];
  rules: ExportRules | null; allowedIps: string[] | null; excludeOutOfStock: boolean;
  token: string; itemCount: number; fxRate: string | null;
  lastRunAt: Date | null; lastError: string | null; createdAt: Date; updatedAt: Date;
}

export interface ExportFeedInput {
  name: string; isActive?: boolean; currency?: ExportCurrency; cronExpr?: string;
  fields?: ExportField[]; rules?: ExportRules | null; allowedIps?: string[] | null; excludeOutOfStock?: boolean;
}

export async function createExportFeed(tenantId: string, input: ExportFeedInput): Promise<ExportFeedRow> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.exportFeeds).values({
      tenantId, name: input.name, isActive: input.isActive ?? true,
      currency: input.currency ?? "TRY", cronExpr: input.cronExpr ?? "manual",
      fields: input.fields ?? [], rules: input.rules ?? null, allowedIps: input.allowedIps ?? null,
      excludeOutOfStock: input.excludeOutOfStock ?? true,
      token: randomBytes(18).toString("base64url"),
    }).returning();
    return row as unknown as ExportFeedRow;
  });
}

export async function updateExportFeed(tenantId: string, id: string, patch: Partial<ExportFeedInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ["name", "isActive", "currency", "cronExpr", "fields", "rules", "allowedIps", "excludeOutOfStock"] as const) {
      if (patch[k] !== undefined) set[k] = patch[k];
    }
    await tx.update(schema.exportFeeds).set(set).where(eq(schema.exportFeeds.id, id));
  });
}

/** Cron örtüşme koruması: üretimden ÖNCE lastRunAt'ı ilerletir → uzun süren XML üretimi (dakikalarca görsel
 *  aynalama) biterken sonraki 60 sn'lik tick aynı export'u ikinci kez due görüp eşzamanlı üretime + görsel GC
 *  yarışına sokmasın. saveGeneratedXml sonda tekrar günceller; bu erken damga yarış penceresini kapatır. */
export async function setExportLastRun(tenantId: string, id: string, when: Date = new Date()): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.exportFeeds).set({ lastRunAt: when }).where(eq(schema.exportFeeds.id, id)));
}

export async function deleteExportFeeds(tenantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.exportFeeds).where(inArray(schema.exportFeeds.id, ids));
  });
}

export async function listExportFeeds(tenantId: string): Promise<ExportFeedRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.exportFeeds.id, tenantId: schema.exportFeeds.tenantId, name: schema.exportFeeds.name,
      isActive: schema.exportFeeds.isActive, currency: schema.exportFeeds.currency, cronExpr: schema.exportFeeds.cronExpr,
      fields: schema.exportFeeds.fields, rules: schema.exportFeeds.rules, allowedIps: schema.exportFeeds.allowedIps, excludeOutOfStock: schema.exportFeeds.excludeOutOfStock,
      token: schema.exportFeeds.token, itemCount: schema.exportFeeds.itemCount,
      fxRate: schema.exportFeeds.fxRate, lastRunAt: schema.exportFeeds.lastRunAt, lastError: schema.exportFeeds.lastError,
      createdAt: schema.exportFeeds.createdAt, updatedAt: schema.exportFeeds.updatedAt,
    }).from(schema.exportFeeds).orderBy(desc(schema.exportFeeds.createdAt));
    return rows as unknown as ExportFeedRow[];
  });
}

export async function getExportFeed(tenantId: string, id: string): Promise<ExportFeedRow | undefined> {
  return withTenant(tenantId, async (tx) => {
    // NOT: relational query API (tx.query.exportFeeds) yerine düz select — çalışma anında
    // drizzle ilişkisel registry'de tablo bulunamayınca "findFirst of undefined" veriyordu.
    const [row] = await tx.select().from(schema.exportFeeds).where(eq(schema.exportFeeds.id, id)).limit(1);
    if (!row) return undefined;
    const { generatedXml: _xml, ...rest } = row as Record<string, unknown>;
    return rest as unknown as ExportFeedRow;
  });
}

// ————— Ürün kalemleri —————

export interface ExportItemRow {
  id: string; mscId: string; marginType: "percent" | "fixed"; marginValue: string;
  name: string | null; sku: string | null; brand: string | null; stock: number | null;
}

export async function addExportItems(
  tenantId: string, exportId: string,
  items: { mscId: string; marginType: "percent" | "fixed"; marginValue: number }[],
): Promise<number> {
  if (!items.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.insert(schema.exportFeedItems)
      .values(items.map((i) => ({ tenantId, exportId, mscId: i.mscId, marginType: i.marginType, marginValue: String(i.marginValue) })))
      .onConflictDoUpdate({
        target: [schema.exportFeedItems.exportId, schema.exportFeedItems.mscId],
        set: { marginType: sql`excluded.margin_type`, marginValue: sql`excluded.margin_value` },
      }).returning({ id: schema.exportFeedItems.id });
    await tx.update(schema.exportFeeds)
      .set({ itemCount: sql`(select count(*) from export_feed_items where export_id = ${exportId})` })
      .where(eq(schema.exportFeeds.id, exportId));
    return rows.length;
  });
}

export async function updateExportItemMargin(
  tenantId: string, itemId: string, marginType: "percent" | "fixed", marginValue: number,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.exportFeedItems)
      .set({ marginType, marginValue: String(marginValue) })
      .where(eq(schema.exportFeedItems.id, itemId));
  });
}

export async function removeExportItems(tenantId: string, exportId: string, itemIds: string[]): Promise<void> {
  if (!itemIds.length) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.exportFeedItems)
      .where(and(eq(schema.exportFeedItems.exportId, exportId), inArray(schema.exportFeedItems.id, itemIds)));
    await tx.update(schema.exportFeeds)
      .set({ itemCount: sql`(select count(*) from export_feed_items where export_id = ${exportId})` })
      .where(eq(schema.exportFeeds.id, exportId));
  });
}

export async function listExportItems(
  tenantId: string, exportId: string,
  q: { pageIndex: number; pageSize: number; search?: string },
): Promise<{ rows: ExportItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const i = schema.exportFeedItems, m = schema.masterStockCards;
    const conds = [eq(i.exportId, exportId)];
    if (q.search?.trim()) conds.push(ilike(m.name, `%${q.search.trim()}%`));
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(i).innerJoin(m, eq(m.id, i.mscId)).where(where);
    const rows = await tx.select({
      id: i.id, mscId: i.mscId, marginType: i.marginType, marginValue: i.marginValue,
      name: m.name, sku: m.sku, brand: m.brand, stock: m.stock,
    }).from(i).innerJoin(m, eq(m.id, i.mscId)).where(where)
      .orderBy(asc(m.name)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as unknown as ExportItemRow[], total };
  });
}

/** XML üretimi için: kalemler + tam MSC satırları. */
export async function listExportItemsWithMsc(tenantId: string, exportId: string) {
  return withTenant(tenantId, async (tx) => {
    const i = schema.exportFeedItems, m = schema.masterStockCards;
    return tx.select({ item: i, msc: m }).from(i).innerJoin(m, eq(m.id, i.mscId))
      .where(and(eq(i.exportId, exportId), sql`${m.deletedAt} is null`)).orderBy(asc(m.name));
  });
}

// ————— Ürün dahil etme kuralları (koşula uyan MSC'leri otomatik XML'e al) —————

/** Kurallarda seçilebilir alanlar + operatörleri (UI ve motor ortak kullanır). */
export const EXPORT_RULE_FIELDS = [
  { key: "category", label: "Kategori", type: "text" },
  { key: "brand", label: "Marka", type: "text" },
  { key: "name", label: "Ürün Adı", type: "text" },
  { key: "sku", label: "Stok Kodu (SKU)", type: "text" },
  { key: "barcode", label: "Barkod", type: "text" },
  { key: "stock", label: "Stok", type: "number" },
  { key: "listPrice", label: "Liste Fiyatı", type: "number" },
  { key: "published", label: "Yayın Durumu", type: "bool" },
] as const;
export const EXPORT_RULE_OPS = [
  { key: "eq", label: "eşittir", types: ["text", "number", "bool"] },
  { key: "ne", label: "eşit değildir", types: ["text", "number"] },
  { key: "contains", label: "içerir", types: ["text"] },
  { key: "not_contains", label: "içermez", types: ["text"] },
  { key: "starts_with", label: "ile başlar", types: ["text"] },
  { key: "in_list", label: "listede (virgülle)", types: ["text"] },
  { key: "not_in_list", label: "listede değil", types: ["text"] },
  { key: "gt", label: "büyüktür", types: ["number"] },
  { key: "gte", label: "büyük-eşittir", types: ["number"] },
  { key: "lt", label: "küçüktür", types: ["number"] },
  { key: "lte", label: "küçük-eşittir", types: ["number"] },
  { key: "not_empty", label: "boş değil", types: ["text"] },
  { key: "empty", label: "boş", types: ["text"] },
] as const;

const RULE_COL: Record<string, ReturnType<typeof colOf>> = {};
function colOf(field: string) {
  const m = schema.masterStockCards;
  switch (field) {
    case "category": return m.category; case "brand": return m.brand; case "name": return m.name;
    case "sku": return m.sku; case "barcode": return m.barcode; case "stock": return m.stock;
    case "listPrice": return m.listPrice; case "published": return m.published;
    default: return null;
  }
}

/** Tek koşulu SQL'e çevirir (bilinmeyen alan/operatör → null → yok sayılır). */
function conditionSql(c: ExportRuleCondition): SQL | null {
  const col = RULE_COL[c.field] ?? (RULE_COL[c.field] = colOf(c.field));
  if (!col) return null;
  const v = (c.value ?? "").trim();
  const like = `%${v}%`;
  switch (c.op) {
    case "eq": return c.field === "published" ? eq(col as never, (v === "true" || v === "1" || v === "yayında") as never) : sql`${col}::text = ${v}`;
    case "ne": return sql`coalesce(${col}::text,'') <> ${v}`;
    case "contains": return ilike(col as never, like);
    case "not_contains": return sql`coalesce(${col}::text,'') not ilike ${like}`;
    case "starts_with": return ilike(col as never, `${v}%`);
    case "in_list": { const arr = v.split(",").map((s) => s.trim()).filter(Boolean); return arr.length ? inArray(col as never, arr as never) : sql`false`; }
    case "not_in_list": { const arr = v.split(",").map((s) => s.trim()).filter(Boolean); return arr.length ? sql`coalesce(${col}::text,'') <> all(${arr})` : null; }
    case "gt": return sql`${col} > ${Number(v) || 0}`;
    case "gte": return sql`${col} >= ${Number(v) || 0}`;
    case "lt": return sql`${col} < ${Number(v) || 0}`;
    case "lte": return sql`${col} <= ${Number(v) || 0}`;
    case "not_empty": return sql`coalesce(${col}::text,'') <> ''`;
    case "empty": return sql`coalesce(${col}::text,'') = ''`;
    default: return null;
  }
}

/** Kurala uyan MSC satırları (silinmişler hariç). Kural pasif/koşulsuz → boş.
 *  excludeOutOfStock: stoğu 0 (veya altı) ürünleri SQL'de eler (üst-sınır baskısını da azaltır). */
export async function listMscForExportRules(tenantId: string, rules: ExportRules | null, excludeOutOfStock = false) {
  if (!rules?.enabled || !rules.conditions?.length) return [];
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const parts = rules.conditions.map(conditionSql).filter((x): x is SQL => x != null);
    if (!parts.length) return [];
    const combined = rules.logic === "or" ? or(...parts) : and(...parts);
    const conds = [sql`${m.deletedAt} is null`, combined!];
    if (excludeOutOfStock) conds.push(sql`${m.stock} > 0`);
    return tx.select().from(m).where(and(...conds)).orderBy(asc(m.name)).limit(EXPORT_RULE_MAX);
  });
}

export async function saveGeneratedXml(
  tenantId: string, exportId: string,
  r: { xml?: string; fxRate?: number | null; error?: string | null; itemCount?: number },
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.exportFeeds).set({
      ...(r.xml !== undefined ? { generatedXml: r.xml } : {}),
      // itemCount = XML'e yazılan gerçek ürün sayısı (kural eşleşmeleri + stok filtresi dahil), kalem sayısı değil.
      ...(r.itemCount !== undefined ? { itemCount: r.itemCount } : {}),
      fxRate: r.fxRate != null ? String(r.fxRate) : undefined,
      lastRunAt: new Date(), lastError: r.error ?? null, updatedAt: new Date(),
    }).where(eq(schema.exportFeeds.id, exportId));
  });
}

/** Public servis: token'dan XML (oturumsuz, getDb — RLS dışı tek okuma). */
export async function getExportXmlByToken(token: string, db: Database = getDb()): Promise<{ xml: string; name: string; allowedIps: string[] | null } | null> {
  const [row] = await db.select().from(schema.exportFeeds).where(eq(schema.exportFeeds.token, token)).limit(1);
  if (!row || !row.isActive || !row.generatedXml) return null;
  return { xml: row.generatedXml, name: row.name, allowedIps: (row.allowedIps as string[] | null) ?? null };
}

export interface ExportFeedPickOption { id: string; name: string; supplierName: string | null; productCount: number }

/** "Feed'den Ekle" seçici: bu tenant'ın TÜM feed'leri + o feed'den türeyen (silinmemiş) MSC sayısı.
 *  productCount = 0 olan feed'ler (henüz karta çevrilmemiş) de listede kalır ama eklemede uyarır. */
export async function listFeedsForExportPicker(tenantId: string): Promise<ExportFeedPickOption[]> {
  return withTenant(tenantId, async (tx) => {
    const f = schema.supplierFeeds, s = schema.suppliers, m = schema.masterStockCards;
    const rows = await tx.select({
      id: f.id, name: f.name, supplierName: s.name,
      productCount: sql<number>`count(${m.id}) filter (where ${m.deletedAt} is null)::int`,
    }).from(f)
      .leftJoin(s, eq(s.id, f.supplierId))
      .leftJoin(m, eq(m.feedId, f.id))
      .groupBy(f.id, f.name, s.name)
      .orderBy(asc(f.name));
    return rows as ExportFeedPickOption[];
  });
}

/** Bir feed'den türeyen (silinmemiş) TÜM MSC id'leri — "Feed'in tüm ürünlerini ekle" için. */
export async function listMscIdsByFeed(tenantId: string, feedId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ id: m.id }).from(m)
      .where(and(eq(m.feedId, feedId), sql`${m.deletedAt} is null`));
    return rows.map((r) => r.id);
  });
}

/** Feed ürünlerinden çevrilmiş MSC id'lerini döndürür (sourceFeedProductId → mscId). */
export async function listMscIdsBySourceProducts(tenantId: string, feedProductIds: string[]): Promise<string[]> {
  if (!feedProductIds.length) return [];
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ id: m.id }).from(m)
      .where(and(inArray(m.sourceFeedProductId, feedProductIds), sql`${m.deletedAt} is null`));
    return rows.map((r) => r.id);
  });
}

/** Bir feed güncellenince yeniden üretilmesi gereken AKTİF exportlar:
 *  (a) o feed'den beslenen bir MSC'yi kalem olarak içerenler, VEYA
 *  (b) kuralı açık olup kuralına o feed'den gelen EN AZ BİR ürün uyanlar.
 *  (b) feed'e göre daraltılır: geniş kural + alâkasız feed senkronunda boşuna üretim olmaz.
 *  Not: bir feed ürünü kalıcı silinip (deletedAt) eşleşme 0'a düşerse regen atlanır; o durumu
 *  export'un kendi cron'u temizler (stok=0'a düşen ürün MSC olarak durduğundan burada yakalanır). RLS'li. */
export async function listExportsToRegenForFeed(tenantId: string, feedId: string): Promise<{ id: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const e = schema.exportFeeds, i = schema.exportFeedItems, m = schema.masterStockCards;
    // (a) bu feed'den beslenen kalemi olan exportlar → her zaman regen
    const byItem = await tx.selectDistinct({ id: e.id }).from(e)
      .innerJoin(i, eq(i.exportId, e.id))
      .innerJoin(m, eq(m.id, i.mscId))
      .where(and(eq(e.isActive, true), eq(m.feedId, feedId)));
    const ids = new Set(byItem.map((r) => r.id));
    // (b) kuralı açık exportlar → yalnız kuralına bu feed'den ürün uyanlar
    const ruleExports = await tx.select({ id: e.id, rules: e.rules }).from(e)
      .where(and(eq(e.isActive, true), sql`(${e.rules}->>'enabled')::boolean is true`));
    for (const ex of ruleExports) {
      if (ids.has(ex.id)) continue;
      const rules = ex.rules as ExportRules | null;
      const parts = (rules?.conditions ?? []).map(conditionSql).filter((x): x is SQL => x != null);
      if (!parts.length) continue;
      const combined = rules!.logic === "or" ? or(...parts) : and(...parts);
      const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(m)
        .where(and(sql`${m.deletedAt} is null`, eq(m.feedId, feedId), combined!));
      if ((row?.n ?? 0) > 0) ids.add(ex.id);
    }
    return [...ids].map((id) => ({ id }));
  });
}

/** Üretilmiş XML'i (ağır kolon) tenant-scoped döndürür — önizleme için. RLS'li. */
export async function getExportGeneratedXml(tenantId: string, exportId: string): Promise<string | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ xml: schema.exportFeeds.generatedXml })
      .from(schema.exportFeeds).where(eq(schema.exportFeeds.id, exportId)).limit(1);
    return row?.xml ?? null;
  });
}

/** Bağlantıyı yenile: token'ı döndür → eski URL çalışmaz olur (sızıntı iptali). Yeni token'ı döner. RLS'li. */
export async function rotateExportToken(tenantId: string, exportId: string): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.exportFeeds)
      .set({ token, updatedAt: new Date() })
      .where(eq(schema.exportFeeds.id, exportId));
  });
  return token;
}

/** Worker zamanlayıcısı: cron'lu aktif exportlar (tüm tenant'lar). */
export async function listScheduledExportFeeds(db: Database = getDb()): Promise<{ id: string; tenantId: string; cronExpr: string; lastRunAt: Date | null }[]> {
  const rows = await db.select({
    id: schema.exportFeeds.id, tenantId: schema.exportFeeds.tenantId,
    cronExpr: schema.exportFeeds.cronExpr, lastRunAt: schema.exportFeeds.lastRunAt,
  }).from(schema.exportFeeds)
    .where(and(eq(schema.exportFeeds.isActive, true), sql`${schema.exportFeeds.cronExpr} <> 'manual'`));
  return rows;
}

// ————— Abonelik hatırlatma mailleri (worker cron) —————

export interface SubscriptionMailRow {
  subscriptionId: string; tenantId: string; packageName: string;
  currentPeriodEnd: Date; ownerEmail: string | null; ownerName: string | null;
}

/** Aktif abonelikler + dönem sonu + sahibinin e-postası (worker mail cron'u için, RLS dışı). */
export async function listSubscriptionsForMailCron(db: Database = getDb()): Promise<(SubscriptionMailRow & { reminderSentAt: Date | null; expiredNoticeSentAt: Date | null })[]> {
  const s = schema.subscriptions, p = schema.packages, mem = schema.memberships, u = schema.users;
  const rows = await db.select({
    subscriptionId: s.id, tenantId: s.tenantId, packageName: p.name,
    currentPeriodEnd: s.currentPeriodEnd, reminderSentAt: s.reminderSentAt, expiredNoticeSentAt: s.expiredNoticeSentAt,
    ownerEmail: u.email, ownerName: u.name,
  }).from(s)
    .innerJoin(p, eq(p.id, s.packageId))
    .leftJoin(mem, and(eq(mem.tenantId, s.tenantId), eq(mem.role, "owner")))
    .leftJoin(u, eq(u.id, mem.userId))
    .where(and(eq(s.status, "active"), sql`${s.currentPeriodEnd} is not null`));
  return rows.filter((r) => r.currentPeriodEnd != null) as (SubscriptionMailRow & { reminderSentAt: Date | null; expiredNoticeSentAt: Date | null })[];
}

export async function markSubscriptionMailSent(
  subscriptionId: string, kind: "reminder" | "expired", db: Database = getDb(),
): Promise<void> {
  await db.update(schema.subscriptions)
    .set(kind === "reminder" ? { reminderSentAt: new Date() } : { expiredNoticeSentAt: new Date() })
    .where(eq(schema.subscriptions.id, subscriptionId));
}
