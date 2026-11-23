// Dükkânın panelden girdiği ham ürünler (intake) + hibrit barkod eşleştirme + tenant inceleme kuyruğu.
// Not: Bu kod tabanında çok-tedarikçili "msc_sources" tablosu YOK. Barkod eşleşmesi bilgi amaçlıdır
// (supplier_products.mscId set edilir, mevcut MSC'nin fiyat/stoku DEĞİŞTİRİLMEZ). Onayda ise yeni MSC
// createMasterStockCard ile oluşturulur (supplierId = dükkân). Sipariş yönlendirmesi Faz 2'de bu bağı kullanır.
import { and, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { findMscBySkuOrBarcode, createMasterStockCard } from "./msc";

export interface SupplierProductInput {
  name: string;
  sku?: string | null;
  barcode?: string | null;
  brand?: string | null;
  category?: string | null;
  description?: string | null;
  price?: string | null;
  stock: number;
  images?: string[];
  supplyCommitment?: boolean;
  deliveryDays?: number | null;
}

export interface SupplierProductRow {
  id: string;
  supplierId: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  brand: string | null;
  category: string | null;
  description: string | null;
  price: string | null;
  stock: number;
  images: string[];
  supplyCommitment: boolean;
  deliveryDays: number | null;
  discoverable: boolean;
  discoverMarkupPct: string | null;
  status: "pending" | "linked" | "rejected";
  mscId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Ürün limiti aşımında fırlatılır (web katmanı mesaja çevirir). */
export const LIMIT_ERROR = "SUPPLIER_PRODUCT_LIMIT";

export interface BarcodeLookup { name: string; sku: string | null; brand: string | null; category: string | null; barcode: string }

/** Barkodu sistemde (MSC → yoksa feed ürünleri) arar; bulursa ad/sku/marka/kategori döner (dükkân formunu otomatik doldurur). */
export async function lookupProductByBarcode(tenantId: string, barcode: string): Promise<BarcodeLookup | null> {
  const b = (barcode ?? "").trim();
  if (!b) return null;
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const [msc] = await tx.select({ name: m.name, sku: m.sku, brand: m.brand, category: m.category }).from(m).where(eq(m.barcode, b)).limit(1);
    if (msc) return { name: msc.name, sku: msc.sku, brand: msc.brand, category: msc.category, barcode: b };
    const fp = schema.feedProducts;
    const [f] = await tx.select({ name: fp.name, sku: fp.sku, brand: fp.brand, category: fp.category }).from(fp).where(or(eq(fp.gtin, b), eq(fp.matchValue, b))).limit(1);
    if (f && f.name) return { name: f.name, sku: f.sku, brand: f.brand, category: f.category, barcode: b };
    return null;
  });
}

const norm = (v: string | null | undefined) => { const t = (v ?? "").trim(); return t === "" ? null : t; };

/** Dükkân kartlarında KDV oranı bilinmiyorsa varsayılan (%). Kartta değiştirilebilir; senkron kartın oranını kullanır. */
export const SHOP_DEFAULT_VAT = 20;

/** Dükkân fiyatı → kartın KDV HARİÇ maliyeti (liste fiyatı). Dükkân "KDV Dahil" giriyorsa KDV ayrılır;
 *  aksi halde fiyat olduğu gibi kalır. Fiyat motoru (computeMscPricing) KDV'yi satışta ekler. Saf. */
export function shopCostExVat(price: string | number | null | undefined, vatMode: string | null | undefined, vatRate: number | null | undefined): string | null {
  const p = typeof price === "number" ? price : parseFloat(String(price ?? "").trim());
  if (!Number.isFinite(p) || p < 0) return null;
  const vat = Number.isFinite(vatRate as number) && (vatRate as number) >= 0 ? (vatRate as number) : SHOP_DEFAULT_VAT;
  const cost = vatMode === "excluded" ? p : p / (1 + vat / 100);
  return (Math.round(cost * 10000) / 10000).toFixed(4);
}

/**
 * Dükkânın güncel fiyat/stok/varsayılan kârını, dükkândan AÇILMIŞ satış kartlarına taşır ve değişen kartların
 * yayınlarını senkron kuyruğuna işaretler (drain siteye gönderir). Yalnız kaynağı bu dükkân olan kartlar
 * (supplier_id = dükkân, feed kaynağı YOK): barkodla mevcut bir feed kartına bağlanmış dükkân ürünü o kartın
 * fiyat/stoğunu DEĞİŞTİRMEZ. Karta giden stok = dükkân stoğu − Güvenlik Payı (en az 0). Stok kilitliyse (lockedFields 'stock') stok yazılmaz. ids verilmezse dükkânın tümü.
 */
export async function syncShopProductsToMsc(tenantId: string, supplierId: string, ids?: string[]): Promise<number> {
  if (ids && ids.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    const idFilter = ids ? sql`and sp.id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``;
    const res = await tx.execute(sql`
      with src as (
        select m.id as msc_id,
          coalesce(m.vat_rate, ${SHOP_DEFAULT_VAT})::numeric as vat,
          sp.price::numeric as price, greatest(sp.stock - coalesce(cfg.safety_buffer, 0), 0) as stock,
          coalesce(cfg.price_vat_mode, 'included') as mode,
          s.default_profit_margin as sup_margin
        from supplier_products sp
        join master_stock_cards m on m.id = sp.msc_id
        left join supplier_portal cfg on cfg.supplier_id = sp.supplier_id
        left join suppliers s on s.id = sp.supplier_id
        where sp.supplier_id = ${supplierId}::uuid and sp.status = 'linked' ${idFilter}
          and m.supplier_id = sp.supplier_id and m.source_feed_product_id is null and m.deleted_at is null
      ), calc as (
        select msc_id, vat, stock, sup_margin,
          case when price is null or price < 0 then null
               when mode = 'excluded' then round(price, 4)
               else round(price / (1 + vat / 100), 4) end as cost
        from src
      ), changed as (
        update master_stock_cards m set
          list_price = coalesce(c.cost, m.list_price),
          vat_rate = c.vat,
          stock = case when coalesce(m.locked_fields, '[]'::jsonb) ? 'stock' then m.stock else c.stock end,
          supplier_margin = case when m.margin_type = 'percent' and c.sup_margin is not null then c.sup_margin else m.supplier_margin end,
          updated_at = now()
        from calc c
        where m.id = c.msc_id and (
          m.list_price is distinct from coalesce(c.cost, m.list_price)
          or m.vat_rate is distinct from c.vat
          or (not (coalesce(m.locked_fields, '[]'::jsonb) ? 'stock') and m.stock is distinct from c.stock)
          or (m.margin_type = 'percent' and c.sup_margin is not null and m.supplier_margin is distinct from c.sup_margin)
        )
        returning m.id
      ), pend as (
        update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
        from changed c
        where p.msc_id = c.id and p.status <> 'removed'
          and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
        returning p.id
      )
      select (select count(*) from changed)::int as cards
    `);
    const rows = (res as unknown as { rows?: { cards: number }[] }).rows ?? (res as unknown as { cards: number }[]);
    return Number((rows as { cards: number }[])[0]?.cards ?? 0);
  });
}

/** Dükkânın ürün kaydı. Aynı barkod varsa günceller (limit'e saymaz); yeni ise limit kontrolü yapıp ekler.
 *  Barkod mevcut bir MSC ile eşleşirse status=linked+mscId, aksi halde status=pending. */
export async function upsertSupplierProduct(
  tenantId: string,
  supplierId: string,
  input: SupplierProductInput,
): Promise<{ id: string; status: string }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const barcode = norm(input.barcode);
    // Otomatik kataloğa alma YOK: ürün havuzda "pending" (beklemede) bekler; tenant "Kataloğa Al" der.
    // aynı dükkânda aynı barkod varsa günceller (durum/mscId'ye DOKUNMAZ).
    const existing = barcode
      ? (await tx.select({ id: sp.id, status: sp.status }).from(sp).where(and(eq(sp.supplierId, supplierId), eq(sp.barcode, barcode))).limit(1))[0]
      : undefined;

    const editable = {
      name: input.name.trim().slice(0, 500), sku: norm(input.sku),
      barcode, brand: norm(input.brand), category: norm(input.category), description: norm(input.description),
      price: norm(input.price), stock: Math.max(0, Math.round(input.stock || 0)),
      images: input.images ?? [], supplyCommitment: !!input.supplyCommitment,
      deliveryDays: input.deliveryDays != null ? Math.max(0, Math.round(input.deliveryDays)) : null, updatedAt: new Date(),
    };

    if (existing) {
      await tx.update(sp).set(editable).where(eq(sp.id, existing.id));
      return { id: existing.id, status: existing.status };
    }

    // yeni kayıt → limit kontrolü
    const [cnt] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(eq(sp.supplierId, supplierId));
    const [lim] = await tx.select({ l: schema.supplierPortal.productLimit }).from(schema.supplierPortal)
      .where(eq(schema.supplierPortal.supplierId, supplierId)).limit(1);
    if (lim && (cnt?.c ?? 0) >= lim.l) throw new Error(LIMIT_ERROR);

    const [row] = await tx.insert(sp).values({ tenantId, supplierId, ...editable, status: "pending", mscId: null }).returning({ id: sp.id });
    return { id: row.id, status: "pending" };
  });
}

export interface SupplierProductFilter {
  search?: string; status?: string; name?: string; sku?: string; barcode?: string;
  priceMin?: number; priceMax?: number; stockMin?: number; stockMax?: number;
}

export async function listSupplierProducts(
  tenantId: string,
  supplierId: string,
  page: number,
  pageSize: number,
  opts?: SupplierProductFilter,
): Promise<{ rows: SupplierProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const conds: SQL[] = [eq(sp.supplierId, supplierId)];
    if (opts?.status) conds.push(eq(sp.status, opts.status));
    if (opts?.search) { const q = `%${opts.search}%`; conds.push(or(ilike(sp.name, q), ilike(sp.sku, q), ilike(sp.barcode, q))!); }
    if (opts?.name) conds.push(ilike(sp.name, `%${opts.name}%`));
    if (opts?.sku) conds.push(ilike(sp.sku, `%${opts.sku}%`));
    if (opts?.barcode) conds.push(ilike(sp.barcode, `%${opts.barcode}%`));
    if (opts?.priceMin != null) conds.push(sql`${sp.price} is not null and ${sp.price}::numeric >= ${opts.priceMin}`);
    if (opts?.priceMax != null) conds.push(sql`${sp.price} is not null and ${sp.price}::numeric <= ${opts.priceMax}`);
    if (opts?.stockMin != null) conds.push(gte(sp.stock, opts.stockMin));
    if (opts?.stockMax != null) conds.push(lte(sp.stock, opts.stockMax));
    const where = and(...conds);
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select().from(sp).where(where)
      .orderBy(desc(sp.updatedAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as SupplierProductRow[], total: c };
  });
}

export async function getSupplierProduct(tenantId: string, supplierId: string, id: string): Promise<SupplierProductRow | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [row] = await tx.select().from(sp).where(and(eq(sp.id, id), eq(sp.supplierId, supplierId))).limit(1);
    return (row as SupplierProductRow) ?? null;
  });
}

export async function updateSupplierProduct(
  tenantId: string,
  supplierId: string,
  id: string,
  patch: Partial<SupplierProductInput>,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined) set.name = patch.name.trim().slice(0, 500);
    if (patch.brand !== undefined) set.brand = norm(patch.brand);
    if (patch.category !== undefined) set.category = norm(patch.category);
    if (patch.price !== undefined) set.price = norm(patch.price);
    if (patch.stock !== undefined) set.stock = Math.max(0, Math.round(patch.stock || 0));
    if (patch.images !== undefined) set.images = patch.images;
    await tx.update(sp).set(set).where(and(eq(sp.id, id), eq(sp.supplierId, supplierId)));
  });
}

/** Bir MSC'ye bağlı (kataloğa alınmış) dükkân ürününü + dükkân adını döndürür — MSC kaynak sekmesi için. */
export async function getSupplierProductByMsc(tenantId: string, mscId: string): Promise<(SupplierProductRow & { shopName: string }) | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers;
    const [row] = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, description: sp.description, price: sp.price, stock: sp.stock, images: sp.images,
      supplyCommitment: sp.supplyCommitment, status: sp.status, mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt,
      shopName: s.name,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(eq(sp.mscId, mscId)).limit(1);
    return (row as SupplierProductRow & { shopName: string }) ?? null;
  });
}

/** Dükkânın ürünlerindeki fiyat/stok min-max sınırları — grid filtre kaydırıcılarını besler. */
export async function getSupplierProductFacets(tenantId: string, supplierId: string): Promise<{ price: { min: number; max: number }; stock: { min: number; max: number } }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [r] = await tx.select({
      pmin: sql<number>`coalesce(floor(min(${sp.price}::numeric)), 0)::int`,
      pmax: sql<number>`coalesce(ceil(max(${sp.price}::numeric)), 0)::int`,
      smin: sql<number>`coalesce(min(${sp.stock}), 0)::int`,
      smax: sql<number>`coalesce(max(${sp.stock}), 0)::int`,
    }).from(sp).where(eq(sp.supplierId, supplierId));
    return { price: { min: r?.pmin ?? 0, max: r?.pmax ?? 0 }, stock: { min: r?.smin ?? 0, max: r?.smax ?? 0 } };
  });
}

export async function countSupplierProducts(tenantId: string, supplierId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ c: sql<number>`count(*)::int` }).from(schema.supplierProducts)
      .where(eq(schema.supplierProducts.supplierId, supplierId));
    return r?.c ?? 0;
  });
}

export async function listReviewQueue(
  tenantId: string,
  page: number,
  pageSize: number,
): Promise<{ rows: (SupplierProductRow & { shopName: string })[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers;
    const where = eq(sp.status, "pending");
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, price: sp.price, stock: sp.stock, images: sp.images, status: sp.status,
      mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt, shopName: s.name,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(where)
      .orderBy(desc(sp.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as (SupplierProductRow & { shopName: string })[], total: c };
  });
}

export interface ShopProductPoolRow extends SupplierProductRow { shopName: string; catalogMscId: string | null }

/** Tüm dükkân ürünleri havuzu (tenant): durum/dükkân/arama filtreli. catalogMscId = barkodu
 *  kataloğunuzda zaten var olan bir MSC'ye denk geliyorsa onun id'si (ipucu). */
export async function listAllShopProducts(
  tenantId: string, page: number, pageSize: number,
  filter?: { status?: string; supplierId?: string; search?: string },
): Promise<{ rows: ShopProductPoolRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, s = schema.suppliers, m = schema.masterStockCards;
    const conds: SQL[] = [];
    if (filter?.status) conds.push(eq(sp.status, filter.status));
    if (filter?.supplierId) conds.push(eq(sp.supplierId, filter.supplierId));
    if (filter?.search) { const q = `%${filter.search}%`; conds.push(or(ilike(sp.name, q), ilike(sp.barcode, q))!); }
    const where = conds.length ? and(...conds) : undefined;
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(sp).where(where);
    const rows = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand,
      category: sp.category, description: sp.description, price: sp.price, stock: sp.stock, images: sp.images,
      supplyCommitment: sp.supplyCommitment, discoverable: sp.discoverable, discoverMarkupPct: sp.discoverMarkupPct,
      status: sp.status, mscId: sp.mscId, createdAt: sp.createdAt, updatedAt: sp.updatedAt, shopName: s.name,
      catalogMscId: sql<string | null>`(select ${m.id} from ${m} where ${m.barcode} = ${sp.barcode} and ${sp.barcode} is not null limit 1)`,
    }).from(sp).innerJoin(s, eq(s.id, sp.supplierId)).where(where)
      .orderBy(desc(sp.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as ShopProductPoolRow[], total: c };
  });
}

/** "Kataloğa Al": barkod kataloğunuzdaki bir MSC'ye denk gelirse ONA bağlar (yeni kart açmaz);
 *  aksi halde yeni MSC oluşturur. status=linked (Satışta), mscId set. */
export async function takeIntoCatalog(tenantId: string, id: string): Promise<{ mscId: string; linkedExisting: boolean }> {
  const sp = schema.supplierProducts;
  const row = await withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(sp).where(eq(sp.id, id)).limit(1);
    return r as SupplierProductRow | undefined;
  });
  if (!row) throw new Error("NOT_FOUND");
  if (row.status === "linked" && row.mscId) return { mscId: row.mscId, linkedExisting: true };
  const hit = row.barcode ? await findMscBySkuOrBarcode(tenantId, null, row.barcode) : null;
  let mscId: string;
  let linkedExisting = false;
  if (hit) { mscId = hit.id; linkedExisting = true; }
  else {
    // Maliyet KDV HARİÇ yazılır (dükkân "KDV Dahil" giriyorsa ayrılır), KDV oranı karta konur (satışta eklenir),
    // kâr = dükkânın (tedarikçinin) "Varsayılan Kâr Marjı". Eskiden KDV dahil fiyat KDV'siz maliyet sayılıp
    // kart %0 KDV ve 0 kârla açılıyordu.
    const meta = await withTenant(tenantId, async (tx) => {
      const [cfg] = await tx.select({ mode: schema.supplierPortal.priceVatMode }).from(schema.supplierPortal)
        .where(eq(schema.supplierPortal.supplierId, row.supplierId)).limit(1);
      const [sup] = await tx.select({ margin: schema.suppliers.defaultProfitMargin }).from(schema.suppliers)
        .where(eq(schema.suppliers.id, row.supplierId)).limit(1);
      return { mode: cfg?.mode ?? "included", margin: sup?.margin ?? null };
    });
    const created = await createMasterStockCard(tenantId, {
      name: row.name, sku: row.sku, barcode: row.barcode, brand: row.brand, category: row.category,
      shortDescription: row.description, listPrice: shopCostExVat(row.price, meta.mode, SHOP_DEFAULT_VAT),
      vatRate: String(SHOP_DEFAULT_VAT), marginType: "percent", supplierMargin: meta.margin,
      stock: row.stock, images: row.images, supplierId: row.supplierId, published: true,
    });
    mscId = created.id;
  }
  await withTenant(tenantId, async (tx) => {
    await tx.update(sp).set({ status: "linked", mscId, updatedAt: new Date() }).where(eq(sp.id, id));
  });
  // Güvenlik payı + kâr + KDV kuralları tek yerden (yeni kart; mevcut feed kartına bağlandıysa dokunmaz).
  if (!linkedExisting) await syncShopProductsToMsc(tenantId, row.supplierId, [id]);
  return { mscId, linkedExisting };
}

// ————————————————————————— Keşfet (dükkânlar-arası pazar) —————————————————————————

export interface DiscoverProductRow {
  kind: "shop" | "catalog"; id: string; name: string; barcode: string | null; brand: string | null; category: string | null;
  description: string | null; images: string[]; stock: number; deliveryDays: number | null;
  markupPct: number; basePrice: number; price: number; // price = komisyon dahil (hesaplanan)
}

export interface DiscoverDetailRow extends DiscoverProductRow {
  sku: string | null; longDescription: string | null; specs: Record<string, string> | null;
}

export interface DiscoverListingRow {
  id: string; mscId: string; name: string; barcode: string | null; brand: string | null; images: string[];
  markupPct: string; price: string; stock: number; deliveryDays: number | null; active: boolean;
}

/** Tenant: bir dükkân ürününü Keşfet'e açar/kapatır + komisyon %'sini ayarlar (yalnız satıştaki ürün). */
export async function setDiscoverable(tenantId: string, id: string, discoverable: boolean, markupPct: number | null): Promise<{ ok: boolean }> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierProducts)
      .set({ discoverable, discoverMarkupPct: markupPct != null ? String(markupPct) : null, updatedAt: new Date() })
      .where(eq(schema.supplierProducts.id, id));
  });
  return { ok: true };
}

/** Keşfet listesi: BAŞKA dükkânların açtığı ürünler + tenant'ın kendi katalog Keşfet ürünleri (UNION).
 *  Dükkân ürününde fiyat=price*(1+komisyon) hesaplanır (fiyat güncellenince yansır); katalog ürününde snapshot fiyat. Kaynak GİZLİ. */
function discoverUnion(viewerSupplierId: string): SQL {
  return sql`
    (select 'shop'::text as kind, sp.id, sp.name, sp.barcode, sp.brand, sp.category, sp.images, sp.stock, sp.delivery_days,
            coalesce(sp.discover_markup_pct,0)::float as markup_pct, sp.price::float as base_price,
            round(sp.price::numeric*(1+coalesce(sp.discover_markup_pct,0)/100),2)::float as price, sp.updated_at
     from supplier_products sp
     where sp.discoverable=true and sp.status='linked' and sp.supplier_id <> ${viewerSupplierId} and sp.stock>0 and sp.price is not null)
    union all
    (select 'catalog'::text as kind, dl.id, m.name, m.barcode, m.brand, m.category, m.images, dl.stock, dl.delivery_days,
            dl.markup_pct::float as markup_pct, dl.price::float as base_price, dl.price::float as price, dl.updated_at
     from discover_listings dl join master_stock_cards m on m.id=dl.msc_id
     where dl.active=true and dl.stock>0)`;
}

export async function listDiscoverProducts(
  tenantId: string, viewerSupplierId: string, page: number, pageSize: number,
  opts?: { search?: string; category?: string },
): Promise<{ rows: DiscoverProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const like = opts?.search ? `%${opts.search}%` : null;
    const union = discoverUnion(viewerSupplierId);
    const conds: SQL[] = [];
    if (like) conds.push(sql`(u.name ilike ${like} or u.barcode ilike ${like} or u.brand ilike ${like})`);
    if (opts?.category) conds.push(sql`u.category = ${opts.category}`);
    const filt = conds.length ? sql`where ${sql.join(conds, sql` and `)}` : sql``;
    const cntRes = await tx.execute(sql`select count(*)::int as c from (${union}) u ${filt}`);
    const total = Number((cntRes as unknown as { c: number }[])[0]?.c ?? 0);
    const res = await tx.execute(sql`select * from (${union}) u ${filt} order by u.updated_at desc limit ${pageSize} offset ${page * pageSize}`);
    const rows = (res as unknown as Record<string, unknown>[]).map((r) => ({
      kind: r.kind as "shop" | "catalog", id: String(r.id), name: String(r.name),
      barcode: r.barcode as string | null, brand: r.brand as string | null, category: r.category as string | null,
      description: null, images: (r.images as string[]) ?? [], stock: Number(r.stock),
      deliveryDays: r.delivery_days != null ? Number(r.delivery_days) : null,
      markupPct: Number(r.markup_pct), basePrice: Number(r.base_price), price: Number(r.price),
    }));
    return { rows, total };
  });
}

/** Keşfet'teki (shop+katalog) ürünlerin kategorileri — sol menü. */
export async function listDiscoverCategories(tenantId: string, viewerSupplierId: string): Promise<{ category: string; count: number }[]> {
  return withTenant(tenantId, async (tx) => {
    const union = discoverUnion(viewerSupplierId);
    const res = await tx.execute(sql`select u.category, count(*)::int as count from (${union}) u where u.category is not null and u.category <> '' group by u.category order by u.category`);
    return (res as unknown as { category: string; count: number }[]).map((r) => ({ category: r.category, count: Number(r.count) }));
  });
}

/** Keşfet ürün detayı: teknik detaylar dahil. Katalog ürününde MSC customValues + uzun açıklama. */
export async function getDiscoverDetail(tenantId: string, viewerSupplierId: string, kind: "shop" | "catalog", id: string): Promise<DiscoverDetailRow | null> {
  return withTenant(tenantId, async (tx) => {
    if (kind === "catalog") {
      const dl = schema.discoverListings, m = schema.masterStockCards;
      const [row] = await tx.select({
        id: dl.id, name: m.name, sku: m.sku, barcode: m.barcode, brand: m.brand, category: m.category,
        description: m.shortDescription, longDescription: m.longDescription, specs: m.customValues, images: m.images,
        stock: dl.stock, deliveryDays: dl.deliveryDays,
        markupPct: sql<number>`${dl.markupPct}::float`, basePrice: sql<number>`${dl.price}::float`, price: sql<number>`${dl.price}::float`,
      }).from(dl).innerJoin(m, eq(m.id, dl.mscId)).where(and(eq(dl.id, id), eq(dl.active, true))).limit(1);
      if (!row) return null;
      return { kind: "catalog", ...row, images: (row.images as string[]) ?? [], deliveryDays: row.deliveryDays != null ? Number(row.deliveryDays) : null } as DiscoverDetailRow;
    }
    const sp = schema.supplierProducts;
    const [row] = await tx.select({
      id: sp.id, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand, category: sp.category,
      description: sp.description, images: sp.images, stock: sp.stock, deliveryDays: sp.deliveryDays,
      markupPct: sql<number>`coalesce(${sp.discoverMarkupPct},0)::float`, basePrice: sql<number>`${sp.price}::float`,
      price: sql<number>`round(${sp.price}::numeric*(1+coalesce(${sp.discoverMarkupPct},0)/100),2)::float`,
    }).from(sp).where(and(eq(sp.id, id), eq(sp.discoverable, true), eq(sp.status, "linked"), sql`${sp.supplierId} <> ${viewerSupplierId}`)).limit(1);
    if (!row) return null;
    return { kind: "shop", ...row, longDescription: null, specs: null, images: (row.images as string[]) ?? [], deliveryDays: row.deliveryDays != null ? Number(row.deliveryDays) : null } as DiscoverDetailRow;
  });
}

/** Tenant: kendi MSC'sini Keşfet'e yayınlar/günceller (fiyat + kâr + stok + teslimat gün snapshot). */
export async function publishDiscoverListing(tenantId: string, mscId: string, markupPct: number, price: number, stock: number, deliveryDays: number | null): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const dl = schema.discoverListings;
    const dd = deliveryDays != null ? Math.max(0, Math.round(deliveryDays)) : null;
    const [ex] = await tx.select({ id: dl.id }).from(dl).where(and(eq(dl.tenantId, tenantId), eq(dl.mscId, mscId))).limit(1);
    if (ex) { await tx.update(dl).set({ markupPct: String(markupPct), price: String(price), stock: Math.max(0, Math.round(stock)), deliveryDays: dd, active: true, updatedAt: new Date() }).where(eq(dl.id, ex.id)); return { id: ex.id }; }
    const [row] = await tx.insert(dl).values({ tenantId, mscId, markupPct: String(markupPct), price: String(price), stock: Math.max(0, Math.round(stock)), deliveryDays: dd, active: true }).returning({ id: dl.id });
    return { id: row.id };
  });
}

export async function listDiscoverListings(tenantId: string): Promise<DiscoverListingRow[]> {
  return withTenant(tenantId, async (tx) => {
    const dl = schema.discoverListings, m = schema.masterStockCards;
    const rows = await tx.select({ id: dl.id, mscId: dl.mscId, name: m.name, barcode: m.barcode, brand: m.brand, images: m.images, markupPct: dl.markupPct, price: dl.price, stock: dl.stock, deliveryDays: dl.deliveryDays, active: dl.active })
      .from(dl).innerJoin(m, eq(m.id, dl.mscId)).where(eq(dl.tenantId, tenantId)).orderBy(desc(dl.updatedAt));
    return rows as DiscoverListingRow[];
  });
}

export async function removeDiscoverListing(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => { await tx.delete(schema.discoverListings).where(eq(schema.discoverListings.id, id)); });
}

/** Keşfet katalog siparişi için: aktif listeleme + MSC bilgisi (fiyat snapshot). */
export async function getDiscoverCatalogForOrder(tenantId: string, id: string): Promise<{ id: string; mscId: string; name: string; barcode: string | null; sku: string | null; price: number; stock: number } | null> {
  return withTenant(tenantId, async (tx) => {
    const dl = schema.discoverListings, m = schema.masterStockCards;
    const [row] = await tx.select({ id: dl.id, mscId: dl.mscId, name: m.name, barcode: m.barcode, sku: m.sku, price: sql<number>`${dl.price}::float`, stock: dl.stock })
      .from(dl).innerJoin(m, eq(m.id, dl.mscId)).where(and(eq(dl.id, id), eq(dl.active, true))).limit(1);
    return row ?? null;
  });
}

/** Katalog Keşfet siparişi sonrası stok düşümü. */
export async function decrementDiscoverListingStock(tenantId: string, id: string, qty: number): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.discoverListings).set({ stock: sql`greatest(0, ${schema.discoverListings.stock} - ${qty})`, updatedAt: new Date() }).where(eq(schema.discoverListings.id, id));
  });
}

/** Sipariş öncesi tek Keşfet ürünü (kaynak dükkân + hesaplı fiyat dahil). */
export async function getDiscoverProductForOrder(tenantId: string, viewerSupplierId: string, id: string): Promise<(DiscoverProductRow & { supplierId: string; sku: string | null }) | null> {
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts;
    const [row] = await tx.select({
      id: sp.id, supplierId: sp.supplierId, name: sp.name, sku: sp.sku, barcode: sp.barcode, brand: sp.brand, category: sp.category,
      description: sp.description, images: sp.images, stock: sp.stock,
      markupPct: sql<number>`coalesce(${sp.discoverMarkupPct}, 0)::float`,
      basePrice: sql<number>`${sp.price}::float`,
      price: sql<number>`round(${sp.price}::numeric * (1 + coalesce(${sp.discoverMarkupPct}, 0) / 100), 2)::float`,
    }).from(sp).where(and(eq(sp.id, id), eq(sp.discoverable, true), eq(sp.status, "linked"), sql`${sp.supplierId} <> ${viewerSupplierId}`)).limit(1);
    return (row as (DiscoverProductRow & { supplierId: string; sku: string | null })) ?? null;
  });
}

export async function rejectSupplierProduct(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierProducts).set({ status: "rejected", updatedAt: new Date() })
      .where(eq(schema.supplierProducts.id, id));
  });
}
