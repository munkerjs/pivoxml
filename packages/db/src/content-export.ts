// İçerik dışa aktarma (Ürünler > İçerik İçe/Dışa Aktarma): seçilen kartların içerik alanları + bağlam (tedarikçi adı, site linki).
// Dosya yeniden içe aktarılabilir biçimde üretilir (lib/contentImport/table.ts).
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

export interface ContentExportRow {
  id: string; name: string; sku: string | null; barcode: string | null; brand: string | null; category: string | null;
  metaTitle: string | null; metaDescription: string | null; metaKeywords: string[];
  shortDescription: string | null; longDescription: string | null; sefUrl: string | null;
  image: string | null; supplier: string | null; supplierProductName: string | null; siteUrl: string | null; lockedFields: string[];
}

export async function listContentExportRows(tenantId: string, ids: string[]): Promise<ContentExportRow[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const out: ContentExportRow[] = [];
    for (let i = 0; i < ids.length; i += 1000) {
      const part = ids.slice(i, i + 1000);
      const rows = (await tx.execute(sql`
        select m.id, m.name, m.sku, m.barcode, m.brand, m.category, m.meta_title, m.meta_description, m.meta_keywords,
               m.short_description, m.long_description, m.sef_url, m.images->>0 image, m.locked_fields,
               s.name supplier, fp.name supplier_product_name,
               (select rtrim(ch.store_url, '/') || '/?p=' || mp.woo_product_id from msc_publications mp join channels ch on ch.id = mp.channel_id
                 where mp.msc_id = m.id and mp.status = 'published' and mp.woo_product_id is not null and ch.status and coalesce(ch.store_url, '') <> ''
                 order by mp.updated_at desc limit 1) site_url
          from master_stock_cards m
          left join suppliers s on s.id = m.supplier_id
          left join feed_products fp on fp.id = m.source_feed_product_id
         where m.id in (${sql.join(part.map((x) => sql`${x}::uuid`), sql`, `)})
         order by m.name`)) as unknown as Record<string, unknown>[];
      for (const r of rows) out.push({
        id: String(r.id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, barcode: (r.barcode as string) ?? null,
        brand: (r.brand as string) ?? null, category: (r.category as string) ?? null,
        metaTitle: (r.meta_title as string) ?? null, metaDescription: (r.meta_description as string) ?? null,
        metaKeywords: Array.isArray(r.meta_keywords) ? (r.meta_keywords as string[]) : [],
        shortDescription: (r.short_description as string) ?? null, longDescription: (r.long_description as string) ?? null,
        sefUrl: (r.sef_url as string) ?? null, image: (r.image as string) ?? null,
        supplier: (r.supplier as string) ?? null, supplierProductName: (r.supplier_product_name as string) ?? null,
        siteUrl: (r.site_url as string) ?? null, lockedFields: Array.isArray(r.locked_fields) ? (r.locked_fields as string[]) : [],
      });
    }
    return out;
  });
}
