// Sipariş Havuzu (Faz 1) veri katmanı: senkron upsert + birleşik liste/detay/özet.
// Kâr, senkron anında web katmanında hesaplanıp burada saklanır (donmuş maliyet).
// NOT: "orders.ts" ödeme siparişleri modülü — bu havuz ayrı (order-pool).
import { and, asc, desc, eq, gte, ilike, inArray, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb, withTenant, type Database } from "./client";
import * as schema from "./schema";
import { lockOrderManualStocks, debitOrderManualStocks } from "./manual-stock";

export type OrderSourceKind = "woocommerce" | "smartstore" | "trendyol" | "hepsiburada" | "n11" | "shop";
/** Ciro/kâr sayılan (gerçekleşen) siparişler: Hazırlanıyor + Kargoda + Teslim/Tamamlandı. Bekliyor (ödeme/onay
 *  bekleyen) ve iptal/iade sayılmaz. Sipariş havuzu özet kartları, grafik ve kârlılık raporu aynı tanımı kullanır. */
export const REALIZED_STATUSES = ["processing", "shipped", "delivered"] as const;
const REALIZED = (o: typeof schema.orders) => sql`${o.normalizedStatus} in ('processing','shipped','delivered')`;

export type OrderStatusKind = "pending" | "processing" | "shipped" | "delivered" | "cancelled" | "returned" | "refunded";
/** Ciro/kâr toplamlarına girmeyen durumlar. */
export const ORDER_DEAD_STATUSES: readonly OrderStatusKind[] = ["cancelled", "returned", "refunded"] as const;

export interface OrderItemInput {
  excelOfferId?: string | null;
  excelOfferRevision?: string | null;
  externalStockCode?: string | null; // Pazaryerinin yayın kimliği (Trendyol barkod, HB merchantSku, N11 stockCode).
  externalProductId?: number | null; // Woo kimliği: stok düşümü SKU maliyet yedeğine güvenmez.
  productName: string | null; sku: string | null; barcode: string | null;
  quantity: number; unitPrice: number | null; mscId: string | null;
  unitCost: number | null; lineProfit: number | null;
}
export interface OrderUpsertInput {
  source: OrderSourceKind; channelId: string; externalOrderNo: string;
  orderNumber: string | null; orderDate: Date | null;
  status: string | null; normalizedStatus: OrderStatusKind;
  customerName: string | null; customerEmail: string | null; customerPhone: string | null; customerTaxId: string | null;
  currency: string; totalAmount: number | null; costTotal: number | null; profitTotal: number | null;
  commissionTotal: number | null; shippingCost: number | null; profitSource: string | null;
  shippingAddress: string | null; cargoProvider: string | null; cargoTrackingNumber: string | null;
  note: string | null; raw: unknown; readOnly: boolean; items: OrderItemInput[];
}

export interface OrderPoolRow {
  id: string; source: OrderSourceKind; channelId: string | null;
  externalOrderNo: string; orderNumber: string | null; orderDate: Date | null;
  status: string | null; normalizedStatus: OrderStatusKind;
  customerName: string | null; customerEmail: string | null; customerPhone: string | null; customerTaxId: string | null;
  currency: string; totalAmount: string | null; costTotal: string | null; profitTotal: string | null;
  commissionTotal: string | null; shippingCost: string | null; profitSource: string | null;
  cargoProvider: string | null; cargoTrackingNumber: string | null; readOnly: boolean;
  syncedAt: Date; createdAt: Date;
  attrSourceType?: string | null; attrSource?: string | null; attrMedium?: string | null; // Menşe (WC Order Attribution)
  /** Site siparişinde ücretsiz kargo nedeni (bkz. freeShippingExpr); pazaryeri/ücretli → null. */
  freeShipping?: "item" | "threshold" | null;
  /** Ücretsiz kargo siparişinde sitenin kargo ücreti (gösterimde düşmek için); yoksa null. */
  freeShippingCost?: string | null;
  /** Site siparişinde tek çekim POS komisyonu (₺); komisyon tanımsız/pazaryeri → null. */
  posCommission?: string | null;
  /** Pazaryeri siparişinde kargoya teslim son tarihi (ISO, raw.shipBy); yoksa null. */
  shipBy?: string | null;
  /** Kalemlerinden biri "Baskılı Ürün Ekle" ile açılmış karta (print_source dolu) bağlı mı. */
  printed?: boolean;
  shopMatch?: boolean; // kalemlerinden biri (barkod/sku) aktif bir dükkânın ürünüyle eşleşiyor mu (portal açıksa hesaplanır)
}
export interface OrderPoolItemRow {
  id: string; productName: string | null; sku: string | null; barcode: string | null;
  quantity: number; unitPrice: string | null; mscId: string | null; unitCost: string | null; lineProfit: string | null;
  mscName: string | null; // eşleşen ürün kartı adı (productName boşsa gösterim + detay linki için)
}
/** Kişiselleştirme değeri (Woo kalemi `_vst_pz`; biçim apps/web lib/personalization/schema.ts PzValue). */
export interface OrderPzValue { id: string; label: string; type: string; value: string; url?: string; price?: number }
export interface OrderPoolDetailRow extends OrderPoolRow { shippingAddress: string | null; note: string | null; items: OrderPoolItemRow[];
  /** Woo siparişinin ham kalemleri (ürün id + SKU) — "Siteden Kaldırıldı" kontrolü için. Woo dışı → []. */
  sourceLines: { productId: number; sku: string; pz?: OrderPzValue[] }[] }

export interface OrderPoolFilters {
  source?: OrderSourceKind; normalizedStatus?: OrderStatusKind; channelId?: string;
  from?: Date; to?: Date; minAmount?: number; maxAmount?: number; search?: string;
  customerName?: string; customerEmail?: string; customerPhone?: string; customerTaxId?: string;
  orderNumber?: string; minProfit?: number; hasProfit?: boolean; origin?: string;
  /** true → bekleme-havuzu kaynaklı kâr sayılmaz (kâr toplamı + "kârlı" yalnız MSC eşleşmesi). */
  excludePoolProfit?: boolean;
  /** Siparişler ekranı ayarı: varsayılan olarak GÖSTERİLMEYEN kaynaklar (açık "Kaynak"/"Kanal" süzgeci seçiliyse yok sayılır). */
  excludeSources?: OrderSourceKind[];
  /** Kargo süresi: "late" = son tarih geçti, "risk" = geçti ya da 6 saatten az kaldı (yalnız kargolanmamış). */
  shipDeadline?: "late" | "risk";
}
const str = (n: number | null): string | null => (n == null ? null : String(n));

type FrozenItem = { productName: string | null; sku: string | null; barcode: string | null; quantity: number; unitPrice: number | null; mscId: string | null; unitCost: number | null; lineProfit: number | null };
/** Kalem maliyeti DONAR: senkron kalemleri silip yeniden yazar; daha önce maliyeti çözülmüş kalemin
 *  birim maliyeti (sipariş anındaki tedarikçi maliyeti) korunur, güncel kart maliyetiyle EZİLMEZ.
 *  Kâr, maliyetten doğrusal türediği için maliyet farkı kadar düzeltilir (adet/fiyat değişse de doğru kalır). */
export function carryFrozenItemCosts<T extends FrozenItem>(previous: { productName: string | null; sku: string | null; barcode: string | null; quantity: number; unitPrice: string | null; mscId: string | null; unitCost: string | null; lineProfit: string | null }[], next: T[]): T[] {
  const key = (x: { productName: string | null; sku: string | null; barcode: string | null }) => `${x.sku ?? ""}|${x.barcode ?? ""}|${x.productName ?? ""}`;
  const pool = new Map<string, typeof previous>();
  for (const p of previous) if (p.unitCost != null) pool.set(key(p), [...(pool.get(key(p)) ?? []), p]);
  return next.map((it) => {
    const old = pool.get(key(it))?.shift();
    if (!old) return it;
    const oldCost = Number(old.unitCost);
    if (!Number.isFinite(oldCost)) return it;
    let lineProfit: number | null;
    if (it.unitCost != null && it.lineProfit != null) lineProfit = Math.round((it.lineProfit + (it.unitCost - oldCost) * it.quantity) * 100) / 100;
    else lineProfit = old.lineProfit != null && old.quantity === it.quantity && Number(old.unitPrice) === it.unitPrice ? Number(old.lineProfit) : it.lineProfit;
    return { ...it, unitCost: oldCost, mscId: it.mscId ?? old.mscId, lineProfit };
  });
}

/** Otomatik fiyat (repricing) anlık görüntüsü — mscId → kartın sipariş anındaki reprice fiyatı + kuralı.
 *  YENİ ve yakın tarihli (≤6 sa) siparişte karttan okunur (ilk senkronda içeri alınan eski siparişler yanlışlıkla
 *  "otomatik fiyatla satıldı" sayılmasın); mevcut siparişte önceki kalemlerden taşınır (donmuş). */
async function orderRepriceSnapshot(
  tx: Database, isNew: boolean, orderDate: Date | null, channelId: string | null,
  previous: { mscId: string | null; repricePrice: string | null; repriceRuleId: string | null }[], items: { mscId: string | null }[],
): Promise<Map<string, { price: string; ruleId: string | null }>> {
  const out = new Map<string, { price: string; ruleId: string | null }>();
  if (!isNew) {
    for (const p of previous) if (p.mscId && p.repricePrice != null) out.set(p.mscId, { price: p.repricePrice, ruleId: p.repriceRuleId });
    return out;
  }
  const ids = [...new Set(items.map((i) => i.mscId).filter((x): x is string => !!x))];
  if (!ids.length || !orderDate || Date.now() - orderDate.getTime() > 6 * 3600_000) return out;
  const m = schema.masterStockCards;
  const rows = await tx.select({ id: m.id, price: m.repricePrice, ruleId: m.repriceRuleId, by: m.repriceByChannel }).from(m)
    .where(and(inArray(m.id, ids), sql`${m.repricePrice} > 0`));
  for (const x of rows) {
    // 0203 site bazlı: siparişin geldiği sitenin otomatik fiyatı (o sitede yoksa kalem "otomatik fiyatla satıldı" sayılmaz).
    if (x.by) {
      const e = channelId ? x.by[channelId] : undefined;
      if (e && e.price > 0) out.set(x.id, { price: String(e.price), ruleId: x.ruleId });
      continue;
    }
    if (x.price != null) out.set(x.id, { price: x.price, ruleId: x.ruleId });
  }
  return out;
}

export interface InsertedOrder { id: string; source: OrderSourceKind; externalOrderNo: string; orderNumber: string | null; totalAmount: number | null; profitTotal: number | null; channelId: string | null }
export interface UpsertOrdersResult { count: number; inserted: InsertedOrder[] }
/** Senkron upsert: uniq (tenant,source,channel,externalOrderNo) anahtarıyla ekle/güncelle;
 *  her siparişin kalemleri silinip yeniden yazılır (dış sistemde değişebilir).
 *  inserted = YENİ eklenen siparişler (xmax=0) — gerçek-zamanlı bildirim/otomasyon için. */
export async function upsertOrders(tenantId: string, rows: OrderUpsertInput[]): Promise<UpsertOrdersResult> {
  if (!rows.length) return { count: 0, inserted: [] };
  const o = schema.orders, oi = schema.orderItems;
  return withTenant(tenantId, async (tx) => {
    const stockContext = await lockOrderManualStocks(tx, rows);
    let n = 0; const inserted: InsertedOrder[] = [];
    for (const r of [...rows].sort((a, b) => `${a.source}:${a.channelId}:${a.externalOrderNo}`.localeCompare(`${b.source}:${b.channelId}:${b.externalOrderNo}`))) {
      const [row] = await tx.insert(o).values({
        tenantId, source: r.source, channelId: r.channelId, externalOrderNo: r.externalOrderNo,
        orderNumber: r.orderNumber, orderDate: r.orderDate, status: r.status, normalizedStatus: r.normalizedStatus,
        customerName: r.customerName, customerEmail: r.customerEmail, customerPhone: r.customerPhone, customerTaxId: r.customerTaxId,
        currency: r.currency, totalAmount: str(r.totalAmount), costTotal: str(r.costTotal), profitTotal: str(r.profitTotal), commissionTotal: str(r.commissionTotal), shippingCost: str(r.shippingCost), profitSource: r.profitSource ?? null,
        shippingAddress: r.shippingAddress, cargoProvider: r.cargoProvider, cargoTrackingNumber: r.cargoTrackingNumber,
        note: r.note, raw: r.raw as never, readOnly: r.readOnly, syncedAt: new Date(), updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [o.tenantId, o.source, o.channelId, o.externalOrderNo],
        set: {
          orderNumber: r.orderNumber, orderDate: r.orderDate, status: r.status, normalizedStatus: r.normalizedStatus,
          customerName: r.customerName, customerEmail: r.customerEmail, customerPhone: r.customerPhone, customerTaxId: r.customerTaxId,
          currency: r.currency, totalAmount: str(r.totalAmount), shippingCost: str(r.shippingCost),
          // NET KÂR DONAR: bir kez hesaplandıysa (mevcut değer NULL değil) sonraki 30 dk'lık senkronlar
          // GÜNCEL kart maliyetiyle YENİDEN yazmasın — sipariş anındaki kâr korunur. Yalnız henüz
          // hesaplanamamışsa (eşleşme yoktu → NULL) sonradan doldurulur. Eskiden koşulsuz eziliyor,
          // eşleşme koparsa mevcut kâr NULL'a bile düşüyordu. (coalesce(mevcut, yeni) = existing öncelikli.)
          costTotal: sql`coalesce(${o.costTotal}, ${str(r.costTotal)})`,
          profitTotal: sql`coalesce(${o.profitTotal}, ${str(r.profitTotal)})`,
          commissionTotal: sql`coalesce(${o.commissionTotal}, ${str(r.commissionTotal)})`,
          profitSource: sql`coalesce(${o.profitSource}, ${r.profitSource ?? null})`,
          shippingAddress: r.shippingAddress,
          // KARGO KORUNUR: shipOrder'ın yazdığı takip no + sağlayıcı, senkron NULL getirince (Woo
          // kargo bilgisi göndermez) SİLİNMESİN. Senkron dolu getirirse (Trendyol vb) güncellensin.
          // (coalesce(yeni, mevcut) = excluded öncelikli ama NULL ezmez.)
          cargoProvider: sql`coalesce(${r.cargoProvider ?? null}, ${o.cargoProvider})`,
          cargoTrackingNumber: sql`coalesce(${r.cargoTrackingNumber ?? null}, ${o.cargoTrackingNumber})`,
          raw: r.raw as never, readOnly: r.readOnly, syncedAt: new Date(), updatedAt: new Date(),
        },
      }).returning({ id: o.id, isNew: sql<boolean>`(xmax = 0)` });
      if (row.isNew) inserted.push({ id: row.id, source: r.source, externalOrderNo: r.externalOrderNo, orderNumber: r.orderNumber, totalAmount: r.totalAmount, profitTotal: r.profitTotal, channelId: r.channelId });
      const previous = row.isNew ? [] : await tx.select({ productName: oi.productName, sku: oi.sku, barcode: oi.barcode, quantity: oi.quantity,
        unitPrice: oi.unitPrice, mscId: oi.mscId, unitCost: oi.unitCost, lineProfit: oi.lineProfit,
        repricePrice: oi.repricePrice, repriceRuleId: oi.repriceRuleId }).from(oi).where(eq(oi.orderId, row.id));
      const items = carryFrozenItemCosts(previous, r.items);
      const reprice = await orderRepriceSnapshot(tx, row.isNew, r.orderDate, r.channelId ?? null, previous, items);
      await tx.delete(oi).where(eq(oi.orderId, row.id));
      if (items.length) {
        await tx.insert(oi).values(items.map((it) => ({
          tenantId, orderId: row.id, productName: it.productName, sku: it.sku, barcode: it.barcode,
          quantity: it.quantity, unitPrice: str(it.unitPrice), mscId: it.mscId,
          unitCost: str(it.unitCost), lineProfit: str(it.lineProfit),
          repricePrice: it.mscId ? reprice.get(it.mscId)?.price ?? null : null,
          repriceRuleId: it.mscId ? reprice.get(it.mscId)?.ruleId ?? null : null,
        })));
      }
      await debitOrderManualStocks(tx, tenantId, row.id, r, stockContext);
      n++;
    }
    return { count: n, inserted };
  });
}

function filterConds(o: typeof schema.orders, f: OrderPoolFilters): SQL[] {
  const c: SQL[] = [];
  if (f.source) c.push(eq(o.source, f.source));
  else if (f.excludeSources?.length && !f.channelId) c.push(notInArray(o.source, f.excludeSources));
  if (f.normalizedStatus) c.push(eq(o.normalizedStatus, f.normalizedStatus));
  if (f.channelId) c.push(eq(o.channelId, f.channelId));
  if (f.shipDeadline) {
    c.push(sql`${o.normalizedStatus} in ('pending','processing') and ${o.raw}->>'shipBy' is not null`);
    c.push(f.shipDeadline === "late"
      ? sql`(${o.raw}->>'shipBy')::timestamptz < now()`
      : sql`(${o.raw}->>'shipBy')::timestamptz < now() + interval '6 hours'`);
  }
  if (f.from) c.push(gte(o.orderDate, f.from));
  if (f.to) c.push(lte(o.orderDate, f.to));
  if (f.minAmount != null) c.push(gte(o.totalAmount, String(f.minAmount)));
  if (f.maxAmount != null) c.push(lte(o.totalAmount, String(f.maxAmount)));
  if (f.customerName?.trim()) c.push(ilike(o.customerName, `%${f.customerName.trim()}%`));
  if (f.customerEmail?.trim()) c.push(ilike(o.customerEmail, `%${f.customerEmail.trim()}%`));
  if (f.customerPhone?.trim()) c.push(ilike(o.customerPhone, `%${f.customerPhone.trim()}%`));
  if (f.customerTaxId?.trim()) c.push(ilike(o.customerTaxId, `%${f.customerTaxId.trim()}%`));
  if (f.orderNumber?.trim()) c.push(or(ilike(o.orderNumber, `%${f.orderNumber.trim()}%`), ilike(o.externalOrderNo, `%${f.orderNumber.trim()}%`))!);
  // Menşe (trafik kaynağı) — raw.attribution (t/s/m) içinde serbest metin; TR eş anlamlıları da eşleştir.
  if (f.origin?.trim()) {
    const raw = f.origin.trim().toLowerCase();
    const syn: Record<string, string> = { organik: "organic", "doğrudan": "typein", dogrudan: "typein", direkt: "direct", reklam: "cpc", referans: "referral", eposta: "email", "e-posta": "email" };
    const terms = [...new Set([raw, syn[raw]].filter(Boolean))] as string[];
    const concat = sql`(coalesce(${o.raw}->'attribution'->>'t','') || ' ' || coalesce(${o.raw}->'attribution'->>'s','') || ' ' || coalesce(${o.raw}->'attribution'->>'m',''))`;
    c.push(or(...terms.map((t) => sql`${concat} ilike ${"%" + t + "%"}`))!);
  }
  if (f.minProfit != null) c.push(gte(o.profitTotal, String(f.minProfit)));
  // Havuz-dışı: yalnız MSC eşleşmesini kâr say (pool kaynaklı kârı yok say).
  const profitOk = f.excludePoolProfit ? sql`${o.profitTotal} is not null and ${o.profitSource} <> 'pool'` : sql`${o.profitTotal} is not null`;
  if (f.hasProfit) c.push(profitOk);
  const q = f.search?.trim();
  if (q) {
    const like = `%${q}%`;
    c.push(or(ilike(o.customerName, like), ilike(o.customerEmail, like), ilike(o.customerPhone, like), ilike(o.orderNumber, like), ilike(o.externalOrderNo, like))!);
  }
  return c;
}

/** Site (Woo) siparişinde kargo ücretsiz mi ve neden: 'item' = kalemlerden biri ücretsiz kargolu ürün kartı (eklenti tüm
 *  siparişin kargosunu sıfırlar), 'threshold' = sitenin ücretsiz kargo barajı aşıldı. Gerçek kaynak Woo `shipping_total`
 *  (senkronda raw.shippingTotal): biliniyorsa yalnız 0 iken etiketlenir. Eski kayıtta yoksa ürün bayrağına GÜVENİLMEZ
 *  (bayrak sonradan açılmış olabilir); yalnız kesin baraj durumu sayılır: toplam ≥ baraj + site kargo ücreti. */
const freeShippingExpr = sql<"item" | "threshold" | null>`(select case
    when "orders"."source" <> 'woocommerce' then null
    when "orders"."raw" ? 'shippingTotal' then case
      when coalesce(nullif("orders"."raw"->>'shippingTotal', '')::numeric, 1) <> 0 then null
      when exists (select 1 from order_items i join master_stock_cards m on m.id = i.msc_id where i.order_id = "orders"."id" and m.free_shipping) then 'item'
      when fs.th > 0 and "orders"."total_amount" >= fs.th then 'threshold' end
    when fs.th > 0 and "orders"."total_amount" >= fs.th + coalesce(fs.cost, 0) then 'threshold' end
  from (select (select nullif(regexp_replace(coalesce(c.settings->'freeShipping'->>'threshold', ''), '[^0-9.]', '', 'g'), '')::numeric
                from channels c where c.id = "orders"."channel_id") as th,
               (select nullif(regexp_replace(coalesce(c.settings->'freeShipping'->>'cost', ''), '[^0-9.]', '', 'g'), '')::numeric
                from channels c where c.id = "orders"."channel_id") as cost) fs)`;

/** Ücretsiz kargo statüsündeki site siparişinde sitenin kargo ücreti (Site > Ayarlar > Ücretsiz Kargo > Kargo Ücreti);
 *  diğerlerinde NULL. "Kargo Fiyatlarını Düş" gösterim hesabı için (tutar/kâr − bu tutar). */
const freeShippingCostExpr = sql<string | null>`(case when ${freeShippingExpr} is not null then (select nullif(regexp_replace(coalesce(c.settings->'freeShipping'->>'cost', ''), '[^0-9.]', '', 'g'), '')::numeric
  from channels c where c.id = "orders"."channel_id") end)`;

/** Site (Woo) siparişinde tek çekim POS komisyonu tutarı = sipariş tutarı × sitenin POS komisyonu % (Site > Ayarlar).
 *  Pazaryeri siparişlerinin kendi komisyonu zaten kâra işlenir → NULL. "Komisyonu Düş" gösterim hesabı için. */
const posCommissionExpr = sql<string | null>`(case when "orders"."source" = 'woocommerce' then (select round("orders"."total_amount" * p.pct / 100, 2)
  from (select nullif(regexp_replace(coalesce(c.settings->>'posCommissionPct', ''), '[^0-9.]', '', 'g'), '')::numeric as pct from channels c where c.id = "orders"."channel_id") p
  where p.pct > 0) end)`;

const LIST_COLS = {
  id: schema.orders.id, source: schema.orders.source, channelId: schema.orders.channelId,
  externalOrderNo: schema.orders.externalOrderNo, orderNumber: schema.orders.orderNumber, orderDate: schema.orders.orderDate,
  status: schema.orders.status, normalizedStatus: schema.orders.normalizedStatus,
  customerName: schema.orders.customerName, customerEmail: schema.orders.customerEmail, customerPhone: schema.orders.customerPhone, customerTaxId: schema.orders.customerTaxId,
  currency: schema.orders.currency, totalAmount: schema.orders.totalAmount, costTotal: schema.orders.costTotal, profitTotal: schema.orders.profitTotal,
  commissionTotal: schema.orders.commissionTotal, shippingCost: schema.orders.shippingCost, profitSource: schema.orders.profitSource,
  cargoProvider: schema.orders.cargoProvider, cargoTrackingNumber: schema.orders.cargoTrackingNumber, readOnly: schema.orders.readOnly,
  syncedAt: schema.orders.syncedAt, createdAt: schema.orders.createdAt,
  // Menşe (trafik kaynağı) — senkronda WC Order Attribution meta'sından çıkarılıp raw.attribution'a yazılır ({t,s,m}). Woo dışı/eski sipariş → null.
  attrSourceType: sql<string | null>`${schema.orders.raw}->'attribution'->>'t'`,
  attrSource: sql<string | null>`${schema.orders.raw}->'attribution'->>'s'`,
  attrMedium: sql<string | null>`${schema.orders.raw}->'attribution'->>'m'`,
  freeShipping: freeShippingExpr,
  freeShippingCost: freeShippingCostExpr,
  posCommission: posCommissionExpr,
  shipBy: sql<string | null>`${schema.orders.raw}->>'shipBy'`,
} as const;

const SORT_COLS = {
  date: schema.orders.orderDate, total: schema.orders.totalAmount, profit: schema.orders.profitTotal,
  status: schema.orders.normalizedStatus, customer: schema.orders.customerName,
};

/** Havuz liste — sunucu sayfalı + filtreli. Varsayılan sıralama: tarih azalan. */
// Dükkân eşleşmesi: siparişin kalemlerinden biri (barkod VEYA sku) aktif bir dükkânın ürününe uyuyor mu.
const shopMatchExpr = sql<boolean>`exists (
  select 1 from order_items i
  join supplier_products sp on (sp.barcode = i.barcode or sp.sku = i.sku)
  join supplier_portal po on po.supplier_id = sp.supplier_id
  where i.order_id = "orders"."id" and po.status = 'active' and sp.status <> 'rejected'
)`;

// Baskılı ürün: kalemlerden biri baskılı karta (master_stock_cards.print_source dolu) eşlenmiş mi. Sayfa başına ≤ pageSize
// satır; order_items(order_id) indeksi + kart PK ile ucuz.
const printedExpr = sql<boolean>`exists (
  select 1 from order_items i
  join master_stock_cards m on m.id = i.msc_id
  where i.order_id = "orders"."id" and m.print_source is not null
)`;

export async function listOrderPoolPage(
  tenantId: string,
  q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean } },
  filters: OrderPoolFilters = {},
  opts: { withShopMatch?: boolean } = {},
): Promise<{ rows: OrderPoolRow[]; total: number }> {
  const o = schema.orders;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters);
    const where = conds.length ? and(...conds) : undefined;
    const sortCol = (q.sort && SORT_COLS[q.sort.id as keyof typeof SORT_COLS]) || o.orderDate;
    const dir = q.sort ? (q.sort.desc ? desc : asc) : desc;
    const cols = opts.withShopMatch ? { ...LIST_COLS, printed: printedExpr, shopMatch: shopMatchExpr } : { ...LIST_COLS, printed: printedExpr };
    const rows = await tx.select(cols).from(o).where(where)
      .orderBy(dir(sortCol), desc(o.id))
      .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    const [cnt] = await tx.select({ c: sql<number>`count(*)::int` }).from(o).where(where);
    return { rows: rows as OrderPoolRow[], total: cnt?.c ?? 0 };
  });
}

/** Havuz özeti — adet + ciro/maliyet/kâr (iptal/iade hariç). */
export async function orderAggregates(tenantId: string, filters: OrderPoolFilters = {}): Promise<{ count: number; revenue: number; cost: number; profit: number; maxOrder: number; freeShipCost: number; freeShipCostProfit: number; posCommissionProfit: number; noProfitCount: number; profitRevenue: number }> {
  const o = schema.orders;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters);
    const where = conds.length ? and(...conds) : undefined;
    const live = REALIZED(o);
    // Havuz-dışı seçiliyse kâr toplamına pool kaynaklı kârı katma.
    const profitLive = filters.excludePoolProfit ? sql`${live} and ${o.profitSource} <> 'pool'` : live;
    const [row] = await tx.select({
      count: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(${o.totalAmount}) filter (where ${live}), 0)::float8`,
      cost: sql<number>`coalesce(sum(${o.costTotal}) filter (where ${live}), 0)::float8`,
      profit: sql<number>`coalesce(sum(${o.profitTotal}) filter (where ${profitLive}), 0)::float8`,
      maxOrder: sql<number>`coalesce(max(${o.totalAmount}) filter (where ${live}), 0)::float8`,
      // Ücretsiz kargo siparişlerinde sitenin kargo ücreti toplamı: tüm (iptal/iade hariç) + yalnız kârı sayılanlar.
      freeShipCost: sql<number>`coalesce(sum(${freeShippingCostExpr}) filter (where ${live}), 0)::float8`,
      freeShipCostProfit: sql<number>`coalesce(sum(${freeShippingCostExpr}) filter (where ${profitLive} and ${o.profitTotal} is not null), 0)::float8`,
      // POS komisyonu toplamı (yalnız kârı sayılan site siparişleri) — "Komisyonu Düş" Net Kâr'dan düşer.
      posCommissionProfit: sql<number>`coalesce(sum(${posCommissionExpr}) filter (where ${profitLive} and ${o.profitTotal} is not null), 0)::float8`,
      // Kârı hesaplanamayan (ürünü karta bağlı olmayan kalemi var) canlı siparişler + kârı BİLİNEN siparişlerin cirosu (doğru marj için).
      noProfitCount: sql<number>`count(*) filter (where ${live} and ${o.profitTotal} is null)::int`,
      profitRevenue: sql<number>`coalesce(sum(${o.totalAmount}) filter (where ${profitLive} and ${o.profitTotal} is not null), 0)::float8`,
    }).from(o).where(where);
    return { count: row?.count ?? 0, revenue: row?.revenue ?? 0, cost: row?.cost ?? 0, profit: row?.profit ?? 0, maxOrder: row?.maxOrder ?? 0,
      freeShipCost: row?.freeShipCost ?? 0, freeShipCostProfit: row?.freeShipCostProfit ?? 0, posCommissionProfit: row?.posCommissionProfit ?? 0,
      noProfitCount: row?.noProfitCount ?? 0, profitRevenue: row?.profitRevenue ?? 0 };
  });
}

// ————— Kârlılık raporu agregasyonları (iptal/iade hariç, net kâr) —————
export interface ProfitGroupRow { key: string; label: string; count: number; revenue: number; cost: number; commission: number; shipping: number; profit: number }
const LIVE = (o: typeof schema.orders) => REALIZED(o);

/** Kanal bazında kârlılık (kanal adıyla). */
export async function orderProfitByChannel(tenantId: string, filters: OrderPoolFilters = {}): Promise<ProfitGroupRow[]> {
  const o = schema.orders, ch = schema.channels;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters); conds.push(LIVE(o));
    const rows = await tx.select({
      key: sql<string>`coalesce(${o.channelId}::text, ${o.source}::text)`,
      // Silinen kanalda ch.name null döner → o.channelName snapshot'ı (M28) → yoksa platform adı.
      label: sql<string>`coalesce(max(${ch.name}), max(${o.channelName}), ${o.source}::text)`,
      count: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(${o.totalAmount}),0)::float8`,
      cost: sql<number>`coalesce(sum(${o.costTotal}),0)::float8`,
      commission: sql<number>`coalesce(sum(${o.commissionTotal}),0)::float8`,
      shipping: sql<number>`coalesce(sum(${o.shippingCost}),0)::float8`,
      profit: sql<number>`coalesce(sum(${o.profitTotal}),0)::float8`,
    }).from(o).leftJoin(ch, eq(ch.id, o.channelId)).where(and(...conds))
      .groupBy(sql`coalesce(${o.channelId}::text, ${o.source}::text)`, o.source).orderBy(sql`8 desc`); // 8 = profit (kargo=7 daima 0)
    return rows as ProfitGroupRow[];
  });
}

/** Kaynak (woocommerce/trendyol/...) bazında kârlılık. */
export async function orderProfitBySource(tenantId: string, filters: OrderPoolFilters = {}): Promise<ProfitGroupRow[]> {
  const o = schema.orders;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters); conds.push(LIVE(o));
    const rows = await tx.select({
      key: sql<string>`${o.source}::text`, label: sql<string>`${o.source}::text`,
      count: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(${o.totalAmount}),0)::float8`,
      cost: sql<number>`coalesce(sum(${o.costTotal}),0)::float8`,
      commission: sql<number>`coalesce(sum(${o.commissionTotal}),0)::float8`,
      shipping: sql<number>`coalesce(sum(${o.shippingCost}),0)::float8`,
      profit: sql<number>`coalesce(sum(${o.profitTotal}),0)::float8`,
    }).from(o).where(and(...conds)).groupBy(o.source).orderBy(sql`8 desc`); // 8 = profit (kargo=7 daima 0)
    return rows as ProfitGroupRow[];
  });
}

export interface TopProductRow { name: string; sku: string | null; image: string | null; mscId: string | null; qty: number; revenue: number; profit: number; orders: number }

interface Enrichable { name: string; sku: string | null; barcode: string | null; image: string | null; mscId: string | null }

/** MSC eşleşmeyen (havuz/bekleme) ürün satırlarına ad/SKU/görsel/mscId doldurur — AYRI sorgular (fan-out yok). */
async function enrichProductRows(tx: Database, tenantId: string, rows: Enrichable[]): Promise<void> {
  const m = schema.masterStockCards;
  const need = rows.filter((r) => !r.image || !r.mscId);
  const keys = [...new Set(need.flatMap((r) => [r.sku, r.barcode].filter((x): x is string => !!x)))];
  if (!keys.length) return;

  // 1) Aynı SKU/barkodlu MSC kartı varsa: mscId (→ ürün detay linki) + ad + görsel.
  const mscHits = await tx.select({ id: m.id, name: m.name, sku: m.sku, barcode: m.barcode, image: sql<string | null>`${m.images} ->> 0` })
    .from(m).where(and(eq(m.tenantId, tenantId), or(inArray(m.sku, keys), inArray(m.barcode, keys))));
  const mBySku = new Map<string, { id: string; name: string | null; image: string | null }>();
  const mByBc = new Map<string, { id: string; name: string | null; image: string | null }>();
  for (const h of mscHits) {
    const v = { id: h.id, name: h.name || null, image: h.image };
    if (h.sku && !mBySku.has(h.sku)) mBySku.set(h.sku, v);
    if (h.barcode && !mByBc.has(h.barcode)) mByBc.set(h.barcode, v);
  }
  for (const r of rows) {
    if (r.mscId) continue;
    const hit = (r.sku && mBySku.get(r.sku)) || (r.barcode && mByBc.get(r.barcode)) || null;
    if (!hit) continue;
    r.mscId = hit.id;
    if (hit.name && (r.name === "—" || r.name === r.sku || r.name === r.barcode)) r.name = hit.name;
    if (!r.image && hit.image) r.image = hit.image;
  }

  // 2) Hâlâ eksikse feed ürününden ad/görsel (link üretmez, yalnız görsel/ad).
  const fp = schema.feedProducts;
  const feeds = await tx.select({ sku: fp.sku, barcode: fp.gtin, name: fp.name, image: sql<string | null>`${fp.images} ->> 0` })
    .from(fp).where(and(eq(fp.tenantId, tenantId), or(inArray(fp.sku, keys), inArray(fp.gtin, keys))));
  const bySku = new Map<string, { name: string | null; image: string | null }>();
  const byBc = new Map<string, { name: string | null; image: string | null }>();
  for (const f of feeds) {
    const v = { name: f.name, image: f.image };
    if (f.sku && !bySku.has(f.sku)) bySku.set(f.sku, v);
    if (f.barcode && !byBc.has(f.barcode)) byBc.set(f.barcode, v);
  }
  for (const r of rows) {
    if (r.mscId && r.image) continue;
    const hit = (r.sku && bySku.get(r.sku)) || (r.barcode && byBc.get(r.barcode)) || null;
    if (!hit) continue;
    if (!r.image && hit.image) r.image = hit.image;
    if (hit.name && (r.name === "—" || r.name === r.sku || r.name === r.barcode)) r.name = hit.name;
  }
}

/** Ürün-kâr satırı için ortak seçim ifadeleri (grup anahtarı + toplamlar). */
function productSelect(o: typeof schema.orders, i: typeof schema.orderItems, m: typeof schema.masterStockCards) {
  return {
    name: sql<string>`coalesce(nullif(max(${m.name}), ''), max(${i.productName}), max(${i.sku}), max(${i.barcode}), '—')`,
    sku: sql<string | null>`coalesce(max(${m.sku}), max(${i.sku}))`,
    barcode: sql<string | null>`max(${i.barcode})`,
    image: sql<string | null>`max(${m.images} ->> 0)`,
    mscId: sql<string | null>`max(${i.mscId}::text)`,
    sources: sql<string[]>`array_agg(distinct ${o.source}::text)`,
    qty: sql<number>`coalesce(sum(${i.quantity}),0)::int`,
    revenue: sql<number>`coalesce(sum(${i.unitPrice} * ${i.quantity}),0)::float8`,
    profit: sql<number>`coalesce(sum(${i.lineProfit}),0)::float8`,
    orders: sql<number>`count(distinct ${o.id})::int`,
  };
}

/** En kârlı ürünler — sipariş kalemlerinden (iptal/iade hariç), kâra göre sıralı. */
export async function topProductsByProfit(tenantId: string, filters: OrderPoolFilters = {}, limit = 20): Promise<TopProductRow[]> {
  const o = schema.orders, i = schema.orderItems, m = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters); conds.push(LIVE(o)); conds.push(sql`${i.lineProfit} is not null`);
    const groupKey = sql`coalesce(${i.mscId}::text, ${i.productName}, ${i.sku}, ${i.barcode})`;
    const rows = await tx.select(productSelect(o, i, m)).from(i)
      .innerJoin(o, eq(o.id, i.orderId)).leftJoin(m, eq(m.id, i.mscId)).where(and(...conds))
      .groupBy(groupKey).orderBy(sql`9 desc`).limit(limit); // 9 = profit (seçim sırası)
    await enrichProductRows(tx, tenantId, rows);
    return rows.map(({ barcode: _b, sources: _s, ...r }) => r) as TopProductRow[];
  });
}

export interface ProductProfitRow { name: string; sku: string | null; image: string | null; mscId: string | null; sources: string[]; qty: number; revenue: number; profit: number; orders: number }
export interface ProductProfitPage { rows: ProductProfitRow[]; total: number; maxRevenue: number; maxProfit: number; maxQty: number; maxOrders: number }

// productSelect seçim sırası (1-tabanlı): name 1, qty 7, revenue 8, profit 9, orders 10.
const PRODUCT_SORT: Record<string, string> = { name: "1", qty: "7", revenue: "8", profit: "9", orders: "10" };

/** Ürün-kâr gridi: kanal/kaynak filtreli, aranabilir, sıralanabilir, sayfalı. maxRevenue/maxQty/maxOrders progress bar için. */
export async function listProductProfitPage(
  tenantId: string,
  filters: OrderPoolFilters,
  q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string },
): Promise<ProductProfitPage> {
  const o = schema.orders, i = schema.orderItems, m = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters); conds.push(LIVE(o)); conds.push(sql`${i.lineProfit} is not null`);
    const s = (q.search ?? "").trim();
    if (s) { const like = `%${s}%`; conds.push(or(ilike(i.productName, like), ilike(i.sku, like), ilike(i.barcode, like), ilike(m.name, like))!); }
    const groupKey = sql`coalesce(${i.mscId}::text, ${i.productName}, ${i.sku}, ${i.barcode})`;
    const base = tx.select(productSelect(o, i, m)).from(i)
      .innerJoin(o, eq(o.id, i.orderId)).leftJoin(m, eq(m.id, i.mscId)).where(and(...conds)).groupBy(groupKey);

    const sortCol = (q.sort && PRODUCT_SORT[q.sort.id]) ? PRODUCT_SORT[q.sort.id] : "9";
    const dir = q.sort?.desc === false ? "asc" : "desc";
    const rows = await base.orderBy(sql.raw(`${sortCol} ${dir} nulls last`)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    await enrichProductRows(tx, tenantId, rows);

    // Toplam grup sayısı + progress bar için global maks (filtreye göre) — AYRI sorgu (sayfadan bağımsız).
    const agg = await tx.execute(sql`
      select count(*)::int as total,
             coalesce(max(revenue),0)::float8 as max_revenue,
             coalesce(max(profit),0)::float8 as max_profit,
             coalesce(max(qty),0)::int as max_qty,
             coalesce(max(orders),0)::int as max_orders
      from (
        select coalesce(sum(${i.unitPrice} * ${i.quantity}),0) as revenue,
               coalesce(sum(${i.lineProfit}),0) as profit,
               coalesce(sum(${i.quantity}),0) as qty,
               count(distinct ${o.id}) as orders
        from ${i} inner join ${o} on ${o.id} = ${i.orderId} left join ${m} on ${m.id} = ${i.mscId}
        where ${and(...conds)} group by ${groupKey}
      ) g
    `);
    const a = (agg as unknown as Record<string, unknown>[])[0] ?? {};
    return {
      rows: rows.map(({ barcode: _b, ...r }) => r) as ProductProfitRow[],
      total: Number(a.total ?? 0), maxRevenue: Number(a.max_revenue ?? 0), maxProfit: Number(a.max_profit ?? 0),
      maxQty: Number(a.max_qty ?? 0), maxOrders: Number(a.max_orders ?? 0),
    };
  });
}

export interface OrderDailyPoint {
  day: string; revenue: number; profit: number; orders: number;
  delivered: number; cancelled: number; shipped: number; returned: number; processing: number; pending: number;
}
/** Günlük seri — grafik metriklerini besler (ciro/kâr iptal-iade hariç; adet + durum kırılımı tüm siparişler). */
export async function orderDailySeries(tenantId: string, filters: OrderPoolFilters = {}): Promise<OrderDailyPoint[]> {
  const o = schema.orders;
  return withTenant(tenantId, async (tx) => {
    const conds = filterConds(o, filters);
    conds.push(sql`${o.orderDate} is not null`);
    const live = REALIZED(o);
    // "Havuz-dışı kâr" filtresi özet kartlarla (orderAggregates:193) TUTARLI olmalı — grafik kârı da
    // pool-kaynaklı kârı hariç tutsun (yoksa kart 0, grafik ₺500 çelişkisi, L11). Ciro etkilenmez.
    const profitLive = filters.excludePoolProfit ? sql`${live} and ${o.profitSource} <> 'pool'` : live;
    const cnt = (s: string) => sql<number>`count(*) filter (where ${o.normalizedStatus} = ${s})::int`;
    const rows = await tx.select({
      day: sql<string>`to_char(${o.orderDate} AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD')`,
      revenue: sql<number>`coalesce(sum(${o.totalAmount}) filter (where ${live}), 0)::float8`,
      profit: sql<number>`coalesce(sum(${o.profitTotal}) filter (where ${profitLive}), 0)::float8`,
      orders: sql<number>`count(*)::int`,
      delivered: cnt("delivered"), cancelled: cnt("cancelled"), shipped: cnt("shipped"),
      returned: sql<number>`count(*) filter (where ${o.normalizedStatus} in ('returned','refunded'))::int`,
      processing: cnt("processing"), pending: cnt("pending"),
    }).from(o).where(and(...conds)).groupBy(sql`to_char(${o.orderDate} AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD')`).orderBy(sql`1`);
    return rows as OrderDailyPoint[];
  });
}

export async function getOrderWithItems(tenantId: string, id: string): Promise<OrderPoolDetailRow | null> {
  const o = schema.orders, oi = schema.orderItems, m = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({
      ...LIST_COLS, shippingAddress: o.shippingAddress, note: o.note,
      sourceLines: sql<{ productId: number; sku: string; pz?: OrderPzValue[] }[]>`(select coalesce(jsonb_agg(jsonb_build_object('productId', coalesce((li->>'productId')::bigint, 0), 'sku', coalesce(li->>'sku', ''), 'pz', coalesce(li->'pz', '[]'::jsonb))), '[]'::jsonb)
        from jsonb_array_elements(case when ${o.source} = 'woocommerce' and jsonb_typeof(${o.raw}->'items') = 'array' then ${o.raw}->'items' else '[]'::jsonb end) li)`,
    }).from(o).where(eq(o.id, id)).limit(1);
    if (!row) return null;
    const items = await tx.select({
      id: oi.id, productName: oi.productName, sku: oi.sku, barcode: oi.barcode,
      quantity: oi.quantity, unitPrice: oi.unitPrice, mscId: oi.mscId, unitCost: oi.unitCost, lineProfit: oi.lineProfit,
      mscName: m.name,
    }).from(oi).leftJoin(m, eq(m.id, oi.mscId)).where(eq(oi.orderId, id));
    return { ...(row as OrderPoolRow), shippingAddress: row.shippingAddress, note: row.note, items: items as OrderPoolItemRow[], sourceLines: Array.isArray(row.sourceLines) ? row.sourceLines : [] };
  });
}

/** Kanal + dış sipariş no ile havuzdaki DONMUŞ kalem maliyetleri (sipariş anındaki birim tedarikçi maliyeti). */
export async function getOrderFrozenItemCosts(tenantId: string, channelId: string, externalOrderNo: string): Promise<{ syncedAt: Date; items: { productName: string | null; sku: string | null; quantity: number; unitCost: string | null; mscId: string | null; mscSku: string | null; mscName: string | null; mscImage: string | null }[] } | null> {
  const o = schema.orders, oi = schema.orderItems, m = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ id: o.id, createdAt: o.createdAt }).from(o)
      .where(and(eq(o.channelId, channelId), eq(o.externalOrderNo, externalOrderNo))).limit(1);
    if (!row) return null;
    // Ürün kartı (msc) bağı senkronda donar → ürün siteden silinse de kart/görsel/SKU gösterilebilir.
    // ctid sırası = tek insert'teki kalem sırası (Woo line_items sırası); SKU'suz kalemler sırayla eşleşir.
    const items = await tx.select({ productName: oi.productName, sku: oi.sku, quantity: oi.quantity, unitCost: oi.unitCost,
      mscId: oi.mscId, mscSku: m.sku, mscName: m.name, mscImage: sql<string | null>`${m.images}->>0` })
      .from(oi).leftJoin(m, eq(m.id, oi.mscId)).where(eq(oi.orderId, row.id)).orderBy(sql`${oi}.ctid`);
    return { syncedAt: row.createdAt, items };
  });
}

/** Verilen id'lerin kaynak/kanal/dış-no bilgisi — toplu durum güncellemesini kanala yönlendirmek için. */
export async function getOrdersByIds(tenantId: string, ids: string[]): Promise<{ id: string; source: OrderSourceKind; channelId: string | null; externalOrderNo: string }[]> {
  if (!ids.length) return [];
  const o = schema.orders;
  return withTenant(tenantId, (tx) =>
    tx.select({ id: o.id, source: o.source, channelId: o.channelId, externalOrderNo: o.externalOrderNo })
      .from(o).where(inArray(o.id, ids))) as Promise<{ id: string; source: OrderSourceKind; channelId: string | null; externalOrderNo: string }[]>;
}

/** Havuz satırlarının durumunu günceller (dış sisteme yazım BAŞARILI olduktan sonra çağrılır). */
export async function setOrderPoolStatus(tenantId: string, ids: string[], status: string, normalizedStatus: OrderStatusKind): Promise<number> {
  if (!ids.length) return 0;
  const o = schema.orders;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.update(o).set({ status, normalizedStatus, updatedAt: new Date() })
      .where(inArray(o.id, ids)).returning({ id: o.id });
    return rows.length;
  });
}

/** Senkron zamanlayıcısı için kanal listesi — aktif, SmartStore hariç tüm tenant kanalları. */
export async function listChannelsForOrderSync(db = getDb()): Promise<{ id: string; tenantId: string; type: string }[]> {
  const ch = schema.channels;
  return db.select({ id: ch.id, tenantId: ch.tenantId, type: sql<string>`${ch.type}::text` })
    .from(ch).where(and(eq(ch.status, true), eq(ch.purpose, "store"), sql`${ch.type} <> 'smartstore'`));
}

/** Tek tenant'ın senkronlanacak kanalları (aktif, SmartStore hariç). RLS'li. */
export async function listOrderSyncChannels(tenantId: string): Promise<{ id: string; type: string; name: string }[]> {
  const ch = schema.channels;
  return withTenant(tenantId, (tx) =>
    tx.select({ id: ch.id, type: sql<string>`${ch.type}::text`, name: ch.name })
      .from(ch).where(and(eq(ch.status, true), eq(ch.purpose, "store"), sql`${ch.type} <> 'smartstore'`)));
}

/** Sipariş kalemi yedek eşleşmesi: ürün sitede silinmiş ve havuzda kart bağı da yoksa, Woo'nun sakladığı
 *  ürün ADIYLA birebir (büyük/küçük harf duyarsız) eşleşen kart. Aynı adda birden çok kart varsa en son güncellenen. */
export async function findMscsByExactNames(tenantId: string, names: string[]): Promise<Record<string, { id: string; sku: string | null; image: string | null }>> {
  const list = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 3))].slice(0, 100);
  if (!list.length) return {};
  const m = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: m.id, name: m.name, sku: m.sku, image: sql<string | null>`${m.images}->>0` }).from(m)
      .where(and(sql`${m.deletedAt} is null`, sql`lower(${m.name}) in (${sql.join(list.map((n) => sql`${n.toLowerCase()}`), sql`, `)})`))
      .orderBy(desc(m.updatedAt)).limit(500);
    const out: Record<string, { id: string; sku: string | null; image: string | null }> = {};
    for (const r of rows) { const k = (r.name ?? "").toLowerCase(); if (!out[k]) out[k] = { id: r.id, sku: r.sku, image: r.image }; }
    return out;
  });
}

/** Siparişler ekranı ayarları (tenants.settings.ordersView; migration gerekmez). */
export interface OrdersViewSettings { hiddenSources: OrderSourceKind[] }
export async function getOrdersViewSettings(tenantId: string): Promise<OrdersViewSettings> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ v: sql<unknown>`${schema.tenants.settings}->'ordersView'` }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const v = (row?.v ?? {}) as { hiddenSources?: unknown };
    return { hiddenSources: Array.isArray(v.hiddenSources) ? v.hiddenSources.filter((x): x is OrderSourceKind => typeof x === "string") : [] };
  });
}
export async function setOrdersViewSettings(tenantId: string, value: OrdersViewSettings): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.tenants)
      .set({ settings: sql`jsonb_set(coalesce(${schema.tenants.settings}, '{}'::jsonb), '{ordersView}', ${JSON.stringify(value)}::jsonb, true)`, updatedAt: new Date() })
      .where(eq(schema.tenants.id, tenantId));
  });
}

/** Kargo gecikme uyarısı (worker, RLS-bypass): kargolanmamış, son tarihi geçmiş ya da `withinHours` içinde dolacak
 *  pazaryeri siparişleri (son 10 günün siparişleri). Bildirimi çağıran yazar. */
export async function listShipDeadlineOrders(withinHours = 6): Promise<{ tenantId: string; id: string; orderNumber: string | null; shipBy: string; channelName: string | null }[]> {
  const db = getDb();
  const rows = (await db.execute(sql`
    select o.tenant_id::text tenant_id, o.id::text id, coalesce(o.order_number, o.external_order_no) order_number,
           o.raw->>'shipBy' ship_by, c.name channel_name
      from orders o left join channels c on c.id = o.channel_id
     where o.normalized_status in ('pending','processing') and o.order_date > now() - interval '10 days'
       and o.raw->>'shipBy' is not null
       and (o.raw->>'shipBy')::timestamptz < now() + make_interval(hours => ${withinHours})
     order by (o.raw->>'shipBy')::timestamptz limit 2000`)) as unknown as { tenant_id: string; id: string; order_number: string | null; ship_by: string; channel_name: string | null }[];
  return rows.map((r) => ({ tenantId: r.tenant_id, id: r.id, orderNumber: r.order_number, shipBy: r.ship_by, channelName: r.channel_name }));
}

/** Hakediş mutabakatı: kanaldaki sipariş numaralarının panel kâr/komisyon/maliyet toplamı (paketler toplanır). */
export async function listOrderPanelTotalsByNumbers(tenantId: string, channelId: string, orderNumbers: string[]): Promise<{ orderNumber: string; profit: number | null; commission: number | null; cost: number | null; status: string | null; id: string }[]> {
  if (!orderNumbers.length) return [];
  return withTenant(tenantId, async (tx) => {
    const all: { order_number: string; id: string; status: string | null; profit: string | null; commission: string | null; cost: string | null }[] = [];
    for (let i = 0; i < orderNumbers.length; i += 5000) {
    const part = orderNumbers.slice(i, i + 5000);
    const rows = (await tx.execute(sql`
      select order_number, min(id::text) id, max(normalized_status) status,
             case when bool_and(profit_total is not null) then sum(profit_total) end profit,
             case when bool_and(commission_total is not null) then sum(commission_total) end commission,
             case when bool_and(cost_total is not null) then sum(cost_total) end cost
        from orders where channel_id = ${channelId} and order_number = any(array[${sql.join(part.map((x) => sql`${x}`), sql`, `)}]::text[])
       group by order_number`)) as unknown as typeof all;
    all.push(...rows);
    }
    const rows = all;
    const n = (v: string | null) => (v == null ? null : Number(v));
    return rows.map((r) => ({ orderNumber: r.order_number, id: r.id, status: r.status, profit: n(r.profit), commission: n(r.commission), cost: n(r.cost) }));
  });
}
