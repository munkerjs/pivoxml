import { eq, asc, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface BrandAuthorizationRow {
  id: string;
  brand: string;
  isAuthorized: boolean;
  documentUrl: string;
  documentTitle: string;
  note: string;
}

export interface BrandAuthorizationInput {
  brand: string;
  isAuthorized?: boolean;
  documentUrl?: string;
  documentTitle?: string;
  note?: string;
}

const COLS = {
  id: schema.brandAuthorizations.id,
  brand: schema.brandAuthorizations.brand,
  isAuthorized: schema.brandAuthorizations.isAuthorized,
  documentUrl: schema.brandAuthorizations.documentUrl,
  documentTitle: schema.brandAuthorizations.documentTitle,
  note: schema.brandAuthorizations.note,
} as const;

/** Tenant'ın tüm marka yetki beyanları (markaya göre alfabetik). */
export async function listBrandAuthorizations(tenantId: string): Promise<BrandAuthorizationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select(COLS).from(schema.brandAuthorizations).orderBy(asc(schema.brandAuthorizations.brand));
    return rows as BrandAuthorizationRow[];
  });
}

/**
 * Marka bazında upsert — (tenant, lower(brand)) tekil. ATOMİK: `ON CONFLICT ... DO UPDATE` ile
 * eşzamanlı iki "yeni marka" isteği yarışsa bile duplicate-key hatası doğmaz (idempotent).
 * Çağıran (saveAuthorization) tüm alanları geçtiği için tam-set uygulanır; yazım (DYMO → Dymo) da güncellenir.
 */
export async function upsertBrandAuthorization(tenantId: string, input: BrandAuthorizationInput): Promise<void> {
  const brand = (input.brand ?? "").trim();
  if (!brand) return;
  const isAuthorized = input.isAuthorized ?? true;
  const documentUrl = input.documentUrl ?? "";
  const documentTitle = input.documentTitle ?? "";
  const note = input.note ?? "";
  return withTenant(tenantId, async (tx) => {
    // Ham SQL: ON CONFLICT hedefi migration'daki UNIQUE index ifadesiyle (tenant_id, lower(brand)) BİREBİR
    // eşleşmeli (drizzle .onConflictDoUpdate target'ı ifade-index kabul etmiyor). RLS withTenant ile korunur.
    await tx.execute(sql`
      insert into brand_authorizations (tenant_id, brand, is_authorized, document_url, document_title, note)
      values (${tenantId}, ${brand}, ${isAuthorized}, ${documentUrl}, ${documentTitle}, ${note})
      on conflict (tenant_id, lower(brand)) do update set
        brand = excluded.brand,
        is_authorized = excluded.is_authorized,
        document_url = excluded.document_url,
        document_title = excluded.document_title,
        note = excluded.note,
        updated_at = now()
    `);
  });
}

/** Toplu upsert — tek işlemde (hepsi ya da hiçbiri); satır başına upsertBrandAuthorization ile aynı ON CONFLICT. */
export async function upsertBrandAuthorizations(tenantId: string, inputs: BrandAuthorizationInput[]): Promise<number> {
  const list = inputs.map((i) => ({ ...i, brand: (i.brand ?? "").trim() })).filter((i) => i.brand);
  if (!list.length) return 0;
  return withTenant(tenantId, async (tx) => {
    for (const i of list) {
      await tx.execute(sql`
        insert into brand_authorizations (tenant_id, brand, is_authorized, document_url, document_title, note)
        values (${tenantId}, ${i.brand}, ${i.isAuthorized ?? true}, ${i.documentUrl ?? ""}, ${i.documentTitle ?? ""}, ${i.note ?? ""})
        on conflict (tenant_id, lower(brand)) do update set
          brand = excluded.brand,
          is_authorized = excluded.is_authorized,
          document_url = excluded.document_url,
          document_title = excluded.document_title,
          note = excluded.note,
          updated_at = now()
      `);
    }
    return list.length;
  });
}

export async function deleteBrandAuthorization(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.delete(schema.brandAuthorizations).where(eq(schema.brandAuthorizations.id, id));
  });
}
