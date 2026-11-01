// AI Mağaza Kurucu (Pivomart): kullanıcının seçtiği marka / kategori / ürünlerden katalog analizine girecek kartlar ve
// seçim ekranının sayıları. Yalnız okuma; çöpteki kartlar hariç.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const uuids = (ids: string[]) => sql`${`{${ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).join(",")}}`}::uuid[]`;
const texts = (xs: string[]) => sql`${`{${xs.map((x) => `"${x.replace(/["\\]/g, (c) => `\\${c}`)}"`).join(",")}}`}::text[]`;

export interface StoreBuilderSelection {
  /** Seçilen markalar (büyük/küçük harf duyarsız). */
  brands?: string[];
  /** Seçilen kategori yolları ("A,B,C"); alt kategoriler dahil. */
  categories?: string[];
  /** Tek tek seçilen kartlar (marka/kategori süzgecinden bağımsız eklenir). */
  ids?: string[];
  priceMin?: number | null;
  priceMax?: number | null;
  inStock?: boolean;
  limit?: number;
}

export interface StoreBuilderCard {
  id: string; name: string; sku: string | null; brand: string | null; category: string | null;
  price: number | null; stock: number; imageCount: number; image: string | null; descLen: number;
}

/** Seçime uyan kartlar: (marka VE/VEYA kategori süzgeci) ∪ elle seçilenler. Stoklu ve görselli kartlar önce. */
export async function listStoreBuilderCards(tenantId: string, s: StoreBuilderSelection): Promise<StoreBuilderCard[]> {
  const brands = (s.brands ?? []).map((b) => b.trim().toLocaleLowerCase("tr-TR")).filter(Boolean);
  const cats = (s.categories ?? []).map((c) => c.trim()).filter(Boolean);
  const ids = s.ids ?? [];
  const limit = Math.max(1, Math.min(s.limit ?? 1500, 5000));
  if (!brands.length && !cats.length && !ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const filt = [
      brands.length ? sql`lower(m.brand) = any(${texts(brands)})` : sql`true`,
      cats.length ? sql`exists (select 1 from unnest(${texts(cats)}) c where m.category = c or m.category like c || ',%')` : sql`true`,
      s.priceMin != null ? sql`coalesce(m.list_price, 0) >= ${s.priceMin}` : sql`true`,
      s.priceMax != null ? sql`coalesce(m.list_price, 0) <= ${s.priceMax}` : sql`true`,
      s.inStock ? sql`m.stock > 0` : sql`true`,
    ];
    const bySel = brands.length || cats.length ? sql`(${sql.join(filt, sql` and `)})` : sql`false`;
    const byIds = ids.length ? sql`m.id = any(${uuids(ids)})` : sql`false`;
    const rows = (await tx.execute(sql`
      select m.id, m.name, m.sku, m.brand, m.category, m.list_price, m.stock, jsonb_array_length(m.images) img_n, m.images->>0 img,
             length(coalesce(m.short_description, '') || coalesce(m.long_description, '')) desc_len
      from master_stock_cards m
      where m.deleted_at is null and (${bySel} or ${byIds})
      order by (m.id = any(${ids.length ? uuids(ids) : sql`'{}'::uuid[]`})) desc, (m.stock > 0) desc, (jsonb_array_length(m.images) > 0) desc, m.stock desc, m.id
      limit ${limit}`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id), name: String(r.name ?? ""), sku: (r.sku as string | null) ?? null, brand: (r.brand as string | null) ?? null,
      category: (r.category as string | null) ?? null, price: r.list_price == null ? null : Number(r.list_price), stock: Number(r.stock ?? 0),
      imageCount: Number(r.img_n ?? 0), image: (r.img as string | null) ?? null, descLen: Number(r.desc_len ?? 0),
    }));
  });
}

/** Seçim ekranı: seçime uyan kart sayısı (stoklu / görselli kırılımıyla) — kurulumdan önce "kaç ürünle kuruluyor". */
export async function countStoreBuilderCards(tenantId: string, s: StoreBuilderSelection): Promise<{ total: number; inStock: number; withImage: number }> {
  const rows = await listStoreBuilderCards(tenantId, { ...s, limit: 5000 });
  return { total: rows.length, inStock: rows.filter((r) => r.stock > 0).length, withImage: rows.filter((r) => r.imageCount > 0).length };
}
