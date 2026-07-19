import { and, asc, desc, eq, ilike, or, sql, count } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

// ————————————————————————— Tedarik Ayarları (otomatik satın alma) —————————————————————————
export interface PurchasingSettings {
  autoEnabled: boolean; autoSend: boolean; aiEmail: boolean; aiInstructions: string | null;
  requireSupplierStock: boolean; autoCron: string | null; approvalThreshold: number; lastRunAt: Date | null;
}
export interface PurchasingSettingsInput {
  autoEnabled: boolean; autoSend: boolean; aiEmail: boolean; aiInstructions?: string | null; requireSupplierStock: boolean; autoCron?: string | null; approvalThreshold?: number;
}

export async function getPurchasingSettings(tenantId: string): Promise<PurchasingSettings> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.purchasingSettings).where(eq(schema.purchasingSettings.tenantId, tenantId)).limit(1);
    return {
      autoEnabled: r?.autoEnabled ?? false, autoSend: r?.autoSend ?? false, aiEmail: r?.aiEmail ?? false,
      aiInstructions: r?.aiInstructions ?? null, requireSupplierStock: r?.requireSupplierStock ?? true,
      autoCron: r?.autoCron ?? null, approvalThreshold: Number(r?.approvalThreshold ?? 0) || 0, lastRunAt: r?.lastRunAt ?? null,
    };
  });
}

export async function savePurchasingSettings(tenantId: string, input: PurchasingSettingsInput): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const vals = {
      autoEnabled: input.autoEnabled, autoSend: input.autoSend, aiEmail: input.aiEmail,
      aiInstructions: input.aiInstructions ?? null, requireSupplierStock: input.requireSupplierStock,
      autoCron: input.autoCron ?? null, approvalThreshold: n2(Math.max(0, input.approvalThreshold ?? 0)), updatedAt: new Date(),
    };
    await tx.insert(schema.purchasingSettings).values({ tenantId, ...vals })
      .onConflictDoUpdate({ target: schema.purchasingSettings.tenantId, set: vals });
  });
}

/** Eşik üstü PO'yu onaylar (gönderim kilidini kaldırır). */
export async function approvePurchaseOrder(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.purchaseOrders).set({ approvedAt: new Date(), updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, id));
  });
}

export async function setPurchasingAutoLastRun(tenantId: string, at: Date = new Date()): Promise<void> {
  const db = getDb();
  await db.update(schema.purchasingSettings).set({ lastRunAt: at }).where(eq(schema.purchasingSettings.tenantId, tenantId));
}

/** Worker döngüsü için: otomatik tedarik açık tenant'lar + zamanlama (global — RLS dışı). */
export async function listTenantsWithAutoProcurement(): Promise<{ id: string; cron: string | null; lastRunAt: Date | null }[]> {
  const db = getDb();
  const rows = await db.select({ id: schema.purchasingSettings.tenantId, cron: schema.purchasingSettings.autoCron, lastRunAt: schema.purchasingSettings.lastRunAt })
    .from(schema.purchasingSettings).where(eq(schema.purchasingSettings.autoEnabled, true));
  return rows;
}

/** Zaten açık (draft/sent/confirmed/partial) bir PO'da bulunan MSC id'leri — tekrar sipariş önlenir. */
export async function mscIdsInOpenPOs(tenantId: string): Promise<Set<string>> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ mscId: schema.purchaseOrderItems.mscId })
      .from(schema.purchaseOrderItems)
      .innerJoin(schema.purchaseOrders, eq(schema.purchaseOrders.id, schema.purchaseOrderItems.poId))
      .where(and(sql`${schema.purchaseOrderItems.mscId} is not null`, sql`${schema.purchaseOrders.status} in ('draft','sent','confirmed','partial')`));
    return new Set(rows.map((r) => r.mscId).filter((x): x is string => !!x));
  });
}

export type PurchaseOrderStatus = "draft" | "sent" | "confirmed" | "partial" | "received" | "cancelled";
export const PO_STATUSES: PurchaseOrderStatus[] = ["draft", "sent", "confirmed", "partial", "received", "cancelled"];
export const PO_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  draft: "Taslak", sent: "Gönderildi", confirmed: "Onaylandı", partial: "Kısmi Teslim", received: "Teslim Alındı", cancelled: "İptal",
};

export interface PoItemInput { mscId?: string | null; name: string; sku?: string | null; supplierSku?: string | null; qty: number; unitCost: number }
export interface PoInput { supplierId?: string | null; currency?: string; note?: string | null; items: PoItemInput[] }

export type PaymentStatus = "unpaid" | "partial" | "paid";
export const PAYMENT_LABEL: Record<PaymentStatus, string> = { unpaid: "Ödenmedi", partial: "Kısmi Ödendi", paid: "Ödendi" };

export interface PurchaseOrderRow {
  id: string; code: string; status: PurchaseOrderStatus; currency: string; note: string | null;
  supplierId: string | null; supplierName: string | null; supplierEmail: string | null;
  itemCount: number; total: string; paymentStatus: PaymentStatus; paidAmount: string; dueDate: Date | null;
  approvedAt: Date | null; sentAt: Date | null; confirmedAt: Date | null; receivedAt: Date | null; createdAt: Date;
}
export interface PurchaseOrderItemRow {
  id: string; mscId: string | null; name: string; sku: string | null; supplierSku: string | null;
  qty: number; unitCost: string; lineTotal: string; receivedQty: number; image: string | null;
  currentCost: number | null; // ürünün güncel tedarikçi maliyeti (mutabakat için)
}
export interface PurchaseOrderDetail extends PurchaseOrderRow { items: PurchaseOrderItemRow[] }

export interface PoQuery { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }
export interface PoFilter { status?: PurchaseOrderStatus; supplierId?: string }

const n2 = (v: number) => (isFinite(v) ? v : 0).toFixed(2);

/** Yeni satın alma siparişi oluşturur (taslak). Toplamları kalemlerden hesaplar. */
export async function createPurchaseOrder(tenantId: string, input: PoInput): Promise<{ id: string; code: string }> {
  return withTenant(tenantId, async (tx) => {
    const items = input.items.filter((i) => i.name.trim() && i.qty > 0);
    const total = items.reduce((s, i) => s + i.qty * i.unitCost, 0);
    // Tenant + yıl bazlı ardışık PO kodu: SA-2026-0001. count(*) DEĞİL, mevcut EN BÜYÜK sıra + 1 kullanılır
    // → silme sonrası kod TEKRARI olmaz. RLS (withTenant) sayesinde yalnız bu tenant'ın kodları görülür
    // (eskiden count global sayıyordu; yeni tenant SA-2026-0042 gibi başlıyordu — o da düzelir).
    const year = new Date().getFullYear();
    const [{ maxnum }] = await tx.select({
      maxnum: sql<number>`coalesce(max(substring(${schema.purchaseOrders.code} from '\\d+$')::int), 0)`,
    }).from(schema.purchaseOrders).where(sql`${schema.purchaseOrders.code} like ${`SA-${year}-%`}`);
    const code = `SA-${year}-${String(Number(maxnum) + 1).padStart(4, "0")}`;
    let supplierEmail: string | null = null;
    if (input.supplierId) {
      const [sup] = await tx.select({ order: schema.suppliers.orderEmail, email: schema.suppliers.email, tech: schema.suppliers.techContactEmail })
        .from(schema.suppliers).where(eq(schema.suppliers.id, input.supplierId)).limit(1);
      supplierEmail = sup?.order || sup?.email || sup?.tech || null;
    }
    const [po] = await tx.insert(schema.purchaseOrders).values({
      tenantId, supplierId: input.supplierId ?? null, code, status: "draft",
      currency: input.currency || "TRY", note: input.note ?? null, supplierEmail,
      itemCount: items.length, total: n2(total),
    }).returning({ id: schema.purchaseOrders.id });
    if (items.length) {
      await tx.insert(schema.purchaseOrderItems).values(items.map((i) => ({
        tenantId, poId: po.id, mscId: i.mscId ?? null, name: i.name.trim(),
        sku: i.sku ?? null, supplierSku: i.supplierSku ?? null,
        qty: i.qty, unitCost: n2(i.unitCost), lineTotal: n2(i.qty * i.unitCost),
      })));
    }
    return { id: po.id, code };
  });
}

const SORT_COL = {
  createdAt: schema.purchaseOrders.createdAt,
  total: schema.purchaseOrders.total,
  code: schema.purchaseOrders.code,
} as const;

export async function listPurchaseOrdersPage(tenantId: string, q: PoQuery, filter?: PoFilter): Promise<{ rows: PurchaseOrderRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const po = schema.purchaseOrders;
    const conds = [] as ReturnType<typeof eq>[];
    if (q.search) conds.push(or(ilike(po.code, `%${q.search}%`), ilike(po.note, `%${q.search}%`))!);
    if (filter?.status) conds.push(eq(po.status, filter.status));
    if (filter?.supplierId) conds.push(eq(po.supplierId, filter.supplierId));
    const where = conds.length ? and(...conds) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(po).where(where);
    const sortCol = q.sort ? SORT_COL[q.sort.id as keyof typeof SORT_COL] : undefined;
    const order = sortCol ? (q.sort!.desc ? desc(sortCol) : asc(sortCol)) : desc(po.createdAt);
    const rows = await tx.select({
      id: po.id, code: po.code, status: po.status, currency: po.currency, note: po.note,
      supplierId: po.supplierId, supplierName: schema.suppliers.name, supplierEmail: po.supplierEmail,
      itemCount: po.itemCount, total: po.total, paymentStatus: po.paymentStatus, paidAmount: po.paidAmount, dueDate: po.dueDate,
      approvedAt: po.approvedAt, sentAt: po.sentAt, confirmedAt: po.confirmedAt, receivedAt: po.receivedAt, createdAt: po.createdAt,
    }).from(po).leftJoin(schema.suppliers, eq(schema.suppliers.id, po.supplierId))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as PurchaseOrderRow[], total: Number(total) };
  });
}

export async function getPurchaseOrder(tenantId: string, id: string): Promise<PurchaseOrderDetail | null> {
  return withTenant(tenantId, async (tx) => {
    const po = schema.purchaseOrders;
    const [row] = await tx.select({
      id: po.id, code: po.code, status: po.status, currency: po.currency, note: po.note,
      supplierId: po.supplierId, supplierName: schema.suppliers.name, supplierEmail: po.supplierEmail,
      itemCount: po.itemCount, total: po.total, paymentStatus: po.paymentStatus, paidAmount: po.paidAmount, dueDate: po.dueDate,
      approvedAt: po.approvedAt, sentAt: po.sentAt, confirmedAt: po.confirmedAt, receivedAt: po.receivedAt, createdAt: po.createdAt,
    }).from(po).leftJoin(schema.suppliers, eq(schema.suppliers.id, po.supplierId)).where(eq(po.id, id)).limit(1);
    if (!row) return null;
    const items = await tx.select({
      id: schema.purchaseOrderItems.id, mscId: schema.purchaseOrderItems.mscId, name: schema.purchaseOrderItems.name,
      sku: schema.purchaseOrderItems.sku, supplierSku: schema.purchaseOrderItems.supplierSku, qty: schema.purchaseOrderItems.qty,
      unitCost: schema.purchaseOrderItems.unitCost, lineTotal: schema.purchaseOrderItems.lineTotal, receivedQty: schema.purchaseOrderItems.receivedQty,
      image: sql<string | null>`${schema.masterStockCards.images}->>0`,
      currentCost: sql<number | null>`${schema.masterStockCards.listPrice}`,
    }).from(schema.purchaseOrderItems)
      .leftJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.purchaseOrderItems.mscId))
      .where(eq(schema.purchaseOrderItems.poId, id)).orderBy(asc(schema.purchaseOrderItems.createdAt));
    const mapped = items.map((i) => ({ ...i, currentCost: i.currentCost == null ? null : Number(i.currentCost) })) as PurchaseOrderItemRow[];
    return { ...(row as PurchaseOrderRow), items: mapped };
  });
}

/** Durum güncelle. sent/confirmed/received için ilgili zaman damgasını da yazar. */
export async function setPurchaseOrderStatus(tenantId: string, id: string, status: PurchaseOrderStatus): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const patch: Record<string, unknown> = { status, updatedAt: new Date() };
    if (status === "sent") patch.sentAt = new Date();
    if (status === "confirmed") patch.confirmedAt = new Date();
    if (status === "received") patch.receivedAt = new Date();
    await tx.update(schema.purchaseOrders).set(patch).where(eq(schema.purchaseOrders.id, id));
  });
}

/** Mal kabul: kalem bazında teslim alınan adedi işler; tümü tamamsa 'received', kısmi ise 'partial'.
 *  bumpStock=true ise farkı MSC stoğuna ekler. */
export async function receivePurchaseOrder(
  tenantId: string, id: string, receipts: { itemId: string; receivedQty: number }[], bumpStock: boolean,
): Promise<{ status: PurchaseOrderStatus }> {
  return withTenant(tenantId, async (tx) => {
    const items = await tx.select().from(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, id));
    const recMap = new Map(receipts.map((r) => [r.itemId, Math.max(0, Math.floor(r.receivedQty))]));
    const receiptLines: { poItemId: string; name: string; qty: number }[] = [];
    let allFull = true, anyReceived = false;
    for (const it of items) {
      if (!recMap.has(it.id)) { if (it.receivedQty < it.qty) allFull = false; if (it.receivedQty > 0) anyReceived = true; continue; }
      const newQty = Math.min(recMap.get(it.id)!, it.qty);
      const delta = newQty - it.receivedQty;
      await tx.update(schema.purchaseOrderItems).set({ receivedQty: newQty }).where(eq(schema.purchaseOrderItems.id, it.id));
      if (delta > 0) receiptLines.push({ poItemId: it.id, name: it.name, qty: delta }); // bu teslimatta gelen fark
      if (bumpStock && delta !== 0 && it.mscId) {
        await tx.update(schema.masterStockCards)
          .set({ stock: sql`coalesce(${schema.masterStockCards.stock}, 0) + ${delta}`, updatedAt: new Date() })
          .where(eq(schema.masterStockCards.id, it.mscId));
      }
      if (newQty < it.qty) allFull = false;
      if (newQty > 0) anyReceived = true;
    }
    // Bu mal kabulde gelen kalemler varsa geçmiş kaydı oluştur.
    if (receiptLines.length > 0) {
      const [rc] = await tx.insert(schema.goodsReceipts).values({ tenantId, poId: id }).returning({ id: schema.goodsReceipts.id });
      await tx.insert(schema.goodsReceiptLines).values(receiptLines.map((l) => ({ tenantId, receiptId: rc.id, poItemId: l.poItemId, name: l.name, qty: l.qty })));
    }
    const status: PurchaseOrderStatus = allFull ? "received" : anyReceived ? "partial" : "confirmed";
    await tx.update(schema.purchaseOrders).set({ status, receivedAt: allFull ? new Date() : null, updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, id));
    return { status };
  });
}

/** Taslak PO'nun kalemlerini ve notunu değiştirir (yalnız status='draft'). Kalemleri tümden yeniler, toplamı hesaplar. */
export async function updateDraftPurchaseOrder(tenantId: string, id: string, input: { note?: string | null; items: PoItemInput[] }): Promise<{ ok: boolean; error?: string }> {
  return withTenant(tenantId, async (tx) => {
    const [po] = await tx.select({ status: schema.purchaseOrders.status }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id)).limit(1);
    if (!po) return { ok: false, error: "Sipariş bulunamadı." };
    if (po.status !== "draft") return { ok: false, error: "Yalnız taslak siparişler düzenlenebilir." };
    const items = input.items.filter((i) => i.name.trim() && i.qty > 0);
    const total = items.reduce((s, i) => s + i.qty * i.unitCost, 0);
    await tx.delete(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, id));
    if (items.length) {
      await tx.insert(schema.purchaseOrderItems).values(items.map((i) => ({
        tenantId, poId: id, mscId: i.mscId ?? null, name: i.name.trim(),
        sku: i.sku ?? null, supplierSku: i.supplierSku ?? null,
        qty: i.qty, unitCost: n2(i.unitCost), lineTotal: n2(i.qty * i.unitCost),
      })));
    }
    await tx.update(schema.purchaseOrders).set({ note: input.note ?? null, itemCount: items.length, total: n2(total), updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, id));
    return { ok: true };
  });
}

export interface GoodsReceiptRow { id: string; receivedAt: Date; note: string | null; lines: { name: string; qty: number }[] }

/** Bir PO'nun mal kabul geçmişi (en yeni önce). */
export async function getGoodsReceipts(tenantId: string, poId: string): Promise<GoodsReceiptRow[]> {
  return withTenant(tenantId, async (tx) => {
    const receipts = await tx.select().from(schema.goodsReceipts).where(eq(schema.goodsReceipts.poId, poId)).orderBy(desc(schema.goodsReceipts.receivedAt));
    if (receipts.length === 0) return [];
    const lines = await tx.select({ receiptId: schema.goodsReceiptLines.receiptId, name: schema.goodsReceiptLines.name, qty: schema.goodsReceiptLines.qty })
      .from(schema.goodsReceiptLines).where(sql`${schema.goodsReceiptLines.receiptId} in (${sql.join(receipts.map((r) => sql`${r.id}::uuid`), sql`, `)})`);
    return receipts.map((r) => ({ id: r.id, receivedAt: r.receivedAt, note: r.note, lines: lines.filter((l) => l.receiptId === r.id).map((l) => ({ name: l.name, qty: l.qty })) }));
  });
}

export async function deletePurchaseOrder(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
  });
}

/** Ödeme kaydı: ödenen tutar + vade. paidAmount'a göre paymentStatus otomatik belirlenir. */
export async function setPurchasePayment(tenantId: string, id: string, paidAmount: number, dueDate: Date | null): Promise<{ ok: boolean; error?: string }> {
  return withTenant(tenantId, async (tx) => {
    const [po] = await tx.select({ total: schema.purchaseOrders.total }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id)).limit(1);
    if (!po) return { ok: false, error: "Sipariş bulunamadı." };
    const paid = Math.max(0, paidAmount);
    const total = Number(po.total) || 0;
    const paymentStatus: PaymentStatus = paid <= 0 ? "unpaid" : paid + 0.001 >= total ? "paid" : "partial";
    await tx.update(schema.purchaseOrders).set({ paidAmount: n2(paid), paymentStatus, dueDate, updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, id));
    return { ok: true };
  });
}

export interface SupplierBalance { supplierId: string | null; supplierName: string; openDebt: number; poCount: number; currency: string }

/** Tedarikçi bazında açık borç: iptal/taslak hariç siparişlerin (toplam − ödenen) toplamı. */
export async function listSupplierBalances(tenantId: string): Promise<SupplierBalance[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select po.supplier_id, coalesce(s.name, 'Tedarikçisiz') as supplier_name,
             max(po.currency) as currency, count(*)::int as po_count,
             sum(po.total - po.paid_amount)::numeric as open_debt
      from purchase_orders po
      left join suppliers s on s.id = po.supplier_id
      where po.status not in ('draft','cancelled') and (po.total - po.paid_amount) > 0.001
      group by po.supplier_id, s.name
      order by open_debt desc
    `);
    const list = ((rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown[])) as Record<string, unknown>[];
    return list.map((r) => ({
      supplierId: (r.supplier_id as string) ?? null, supplierName: r.supplier_name as string,
      openDebt: Number(r.open_debt) || 0, poCount: Number(r.po_count) || 0, currency: (r.currency as string) || "TRY",
    }));
  });
}

export interface SupplierScorecard {
  poCount: number; totalSpend: number; openDebt: number; received: number; cancelled: number;
  cancelRate: number; avgDeliveryDays: number | null; currency: string;
}

/** Tedarikçi performans karnesi: sipariş/ciro/borç, iptal oranı, ortalama teslim süresi. */
export async function getSupplierScorecard(tenantId: string, supplierId: string): Promise<SupplierScorecard> {
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      select
        count(*) filter (where status <> 'draft')::int as po_count,
        coalesce(sum(total) filter (where status not in ('draft','cancelled')), 0)::numeric as total_spend,
        coalesce(sum(total - paid_amount) filter (where status not in ('draft','cancelled')), 0)::numeric as open_debt,
        count(*) filter (where status = 'received')::int as received,
        count(*) filter (where status = 'cancelled')::int as cancelled,
        avg(extract(epoch from (received_at - coalesce(sent_at, created_at))) / 86400.0)
          filter (where status = 'received' and received_at is not null) as avg_days,
        max(currency) as currency
      from purchase_orders where supplier_id = ${supplierId}
    `);
    const r = (((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown[]))[0] ?? {}) as Record<string, unknown>;
    const poCount = Number(r.po_count) || 0;
    const cancelled = Number(r.cancelled) || 0;
    return {
      poCount, totalSpend: Number(r.total_spend) || 0, openDebt: Number(r.open_debt) || 0,
      received: Number(r.received) || 0, cancelled,
      cancelRate: poCount > 0 ? cancelled / poCount : 0,
      avgDeliveryDays: r.avg_days == null ? null : Number(r.avg_days),
      currency: (r.currency as string) || "TRY",
    };
  });
}

export async function purchasingStats(tenantId: string): Promise<{ byStatus: Record<string, number>; openTotal: number; draft: number }> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ status: schema.purchaseOrders.status, c: count(), sum: sql<string>`coalesce(sum(${schema.purchaseOrders.total}), 0)` })
      .from(schema.purchaseOrders).groupBy(schema.purchaseOrders.status);
    const byStatus: Record<string, number> = {};
    let openTotal = 0, draft = 0;
    for (const r of rows) {
      byStatus[r.status] = Number(r.c);
      if (r.status === "draft") draft = Number(r.c);
      if (["sent", "confirmed", "partial"].includes(r.status)) openTotal += Number(r.sum);
    }
    return { byStatus, openTotal, draft };
  });
}

export interface ReorderSuggestion {
  supplierId: string | null; supplierName: string; currency: string;
  items: { mscId: string; name: string; sku: string | null; stock: number; minStock: number; suggestQty: number; unitCost: number; supplierStock: number | null }[];
}

/** Tedarik kuyruğu: stoğu minimumun altına düşen yayınlı ürünleri tedarikçiye göre gruplar.
 *  Önerilen adet = (minStok×2) − mevcut stok (en az 1). Birim maliyet = MSC net alış maliyeti. */
export async function listReorderSuggestions(tenantId: string): Promise<ReorderSuggestion[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select m.id, m.name, m.sku, coalesce(m.stock,0)::int as stock, coalesce(m.min_stock,0)::int as min_stock,
             m.supplier_id, s.name as supplier_name, coalesce(m.cost_currency, 'TRY') as currency,
             coalesce(m.list_price, 0)::numeric as cost_price, fp.stock as supplier_stock
      from master_stock_cards m
      left join suppliers s on s.id = m.supplier_id
      left join feed_products fp on fp.id = m.source_feed_product_id
      where m.deleted_at is null
        and coalesce(m.min_stock,0) > 0 and coalesce(m.stock,0) <= coalesce(m.min_stock,0)
        and exists (select 1 from msc_publications mp join channels ch on ch.id = mp.channel_id
                    where mp.msc_id = m.id and mp.woo_product_id is not null and ch.status = true)
      order by s.name nulls last, m.name
      limit 1000
    `);
    const list = ((rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown[])) as Record<string, unknown>[];
    const groups = new Map<string, ReorderSuggestion>();
    for (const r of list) {
      const key = (r.supplier_id as string) ?? "__none__";
      const g = groups.get(key) ?? {
        supplierId: (r.supplier_id as string) ?? null,
        supplierName: (r.supplier_name as string) ?? "Tedarikçisiz",
        currency: (r.currency as string) || "TRY",
        items: [],
      };
      const stock = Number(r.stock), minStock = Number(r.min_stock);
      g.items.push({
        mscId: r.id as string, name: r.name as string, sku: (r.sku as string) ?? null,
        stock, minStock, suggestQty: Math.max(1, minStock * 2 - stock), unitCost: Number(r.cost_price) || 0,
        supplierStock: r.supplier_stock == null ? null : Number(r.supplier_stock),
      });
      groups.set(key, g);
    }
    return [...groups.values()];
  });
}

export interface PurchaseSearchRow { id: string; name: string; sku: string | null; unitCost: number; currency: string; stock: number; supplierStock: number | null; image: string | null }

/** MSC'leri PO kalemine dönüştürmek için ürün arama (ad/sku). Kendi stoğumuz + tedarikçi stoğu (feed) döner. */
export async function searchMscForPurchase(tenantId: string, q: string, supplierId?: string | null): Promise<PurchaseSearchRow[]> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const fp = schema.feedProducts;
    const conds = [sql`${m.deletedAt} is null`];
    if (q.trim()) conds.push(or(ilike(m.name, `%${q}%`), ilike(m.sku, `%${q}%`))!);
    if (supplierId) conds.push(eq(m.supplierId, supplierId));
    const rows = await tx.select({ id: m.id, name: m.name, sku: m.sku, cost: m.listPrice, cur: m.costCurrency, stock: m.stock, supplierStock: fp.stock, image: sql<string | null>`${m.images}->>0` })
      .from(m).leftJoin(fp, eq(fp.id, m.sourceFeedProductId)).where(and(...conds)).orderBy(asc(m.name)).limit(20);
    return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku ?? null, unitCost: Number(r.cost) || 0, currency: r.cur || "TRY", stock: r.stock ?? 0, supplierStock: r.supplierStock == null ? null : Number(r.supplierStock), image: r.image ?? null }));
  });
}
