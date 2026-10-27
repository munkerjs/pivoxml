import { and, asc, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type CompanyTypeKind = "sahis" | "kurumsal";

export interface SupplierRow {
  id: string;
  tenantId: string;
  name: string;
  legalTitle: string | null;
  ownerName: string | null;
  taxOffice: string | null;
  taxNumber: string | null;
  companyType: CompanyTypeKind;
  website: string | null;
  companyAddress: string | null;
  returnWarehouseAddress: string | null;
  about: string | null;
  phone1: string | null;
  phone2: string | null;
  email: string | null;
  orderEmail: string | null;
  techContactName: string | null;
  techContactEmail: string | null;
  techContactPhone: string | null;
  status: boolean;
  xmlIntegrationActive: boolean;
  priority: number;
  defaultProfitMargin: string | null;
  avgDeliveryDays: number | null;
  employeeCount: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SupplierInput {
  name: string;
  legalTitle?: string | null;
  ownerName?: string | null;
  taxOffice?: string | null;
  taxNumber?: string | null;
  companyType?: CompanyTypeKind;
  website?: string | null;
  companyAddress?: string | null;
  returnWarehouseAddress?: string | null;
  about?: string | null;
  phone1?: string | null;
  phone2?: string | null;
  email?: string | null;
  orderEmail?: string | null;
  techContactName?: string | null;
  techContactEmail?: string | null;
  techContactPhone?: string | null;
  status?: boolean;
  xmlIntegrationActive?: boolean;
  priority?: number;
  defaultProfitMargin?: string | null;
  avgDeliveryDays?: number | null;
  employeeCount?: number | null;
}

export interface SuppliersPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

function orderColumn(id: string | undefined) {
  switch (id) {
    case "name": return schema.suppliers.name;
    case "priority": return schema.suppliers.priority;
    case "avgDeliveryDays": return schema.suppliers.avgDeliveryDays;
    case "status": return schema.suppliers.status;
    case "createdAt": return schema.suppliers.createdAt;
    default: return schema.suppliers.name;
  }
}

export async function listSuppliersPage(tenantId: string, q: SuppliersPageQuery): Promise<{ rows: SupplierRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where: SQL | undefined = q.search ? ilike(schema.suppliers.name, `%${q.search}%`) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.suppliers).where(where);
    const order = q.sort?.desc ? desc(orderColumn(q.sort.id)) : asc(orderColumn(q.sort?.id));
    const rows = await tx.select().from(schema.suppliers).where(where)
      .orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as SupplierRow[], total };
  });
}

/** Tedarikçi sayısı — paket limiti (maxSuppliers) için. */
export async function countSuppliers(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ value: count() }).from(schema.suppliers);
    return Number(r?.value ?? 0);
  });
}

export async function createSupplier(tenantId: string, input: SupplierInput): Promise<SupplierRow> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.suppliers).values({
      tenantId,
      name: input.name,
      legalTitle: input.legalTitle ?? null,
      ownerName: input.ownerName ?? null,
      taxOffice: input.taxOffice ?? null,
      taxNumber: input.taxNumber ?? null,
      companyType: input.companyType ?? "kurumsal",
      website: input.website ?? null,
      companyAddress: input.companyAddress ?? null,
      returnWarehouseAddress: input.returnWarehouseAddress ?? null,
      about: input.about ?? null,
      phone1: input.phone1 ?? null,
      phone2: input.phone2 ?? null,
      email: input.email ?? null,
      orderEmail: input.orderEmail ?? null,
      techContactName: input.techContactName ?? null,
      techContactEmail: input.techContactEmail ?? null,
      techContactPhone: input.techContactPhone ?? null,
      status: input.status ?? true,
      xmlIntegrationActive: input.xmlIntegrationActive ?? true,
      priority: input.priority ?? 0,
      defaultProfitMargin: input.defaultProfitMargin ?? null,
      avgDeliveryDays: input.avgDeliveryDays ?? null,
      employeeCount: input.employeeCount ?? null,
    }).returning();
    return row as SupplierRow;
  });
}

export async function updateSupplier(tenantId: string, id: string, patch: Partial<SupplierInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    const keys: (keyof SupplierInput)[] = [
      "name", "legalTitle", "ownerName", "taxOffice", "taxNumber", "companyType", "website",
      "companyAddress", "returnWarehouseAddress", "about", "phone1", "phone2", "email", "orderEmail",
      "techContactName", "techContactEmail", "techContactPhone", "status", "xmlIntegrationActive",
      "priority", "defaultProfitMargin", "avgDeliveryDays", "employeeCount",
    ];
    for (const k of keys) if (patch[k] !== undefined) set[k] = patch[k];
    const [prev] = patch.avgDeliveryDays !== undefined
      ? await tx.select({ d: schema.suppliers.avgDeliveryDays }).from(schema.suppliers).where(eq(schema.suppliers.id, id)).limit(1)
      : [];
    await tx.update(schema.suppliers).set(set).where(eq(schema.suppliers.id, id));
    // Ortalama teslim süresi değişti → bu tedarikçinin sitedeki ürünlerinin "En geç X iş günü içinde kargoya verilir"
    // bilgisi (_vt_delivery_days) güncellensin: yayınları "deliveryDays" bekleyen alanıyla işaretle (eskiden hiç gitmiyordu).
    if (prev && (prev.d ?? null) !== (patch.avgDeliveryDays ?? null)) {
      await tx.execute(sql`
        update msc_publications p set
          pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0, last_sync_attempt_at = null,
          pending_fields = (select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements_text(coalesce(p.pending_fields, '[]'::jsonb) || '["deliveryDays"]'::jsonb) as t(e))
        from master_stock_cards m
        where m.id = p.msc_id and m.supplier_id = ${id}::uuid and m.deleted_at is null
          and p.status <> 'removed' and p.woo_product_id is not null`);
    }
  });
}

export async function deleteSuppliers(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    // Yetim portal erişimini önle: silinen supplier'lara bağlı membership'leri de temizle (L38).
    // memberships.supplierId FK'sız olduğu için elle silinir; tenant kapsamı RLS + açık tenantId ile.
    await tx.delete(schema.memberships)
      .where(and(eq(schema.memberships.tenantId, tenantId), inArray(schema.memberships.supplierId, ids)));
    await tx.delete(schema.suppliers).where(inArray(schema.suppliers.id, ids));
  });
}

export async function getSupplier(tenantId: string, id: string): Promise<SupplierRow | undefined> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(schema.suppliers).where(eq(schema.suppliers.id, id)).limit(1);
    return row as SupplierRow | undefined;
  });
}
