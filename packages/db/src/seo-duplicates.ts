// SEO > Aynı Adlı Ürünler: bir sitede adı birebir aynı yayındaki kartlar + sitede yayındaki MANUEL kartlar için
// tedarikçi havuzunda (feed_products) aynı ad / barkod / stok kodlu ürün önerileri. Yalnız OKUR.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const rowsOf = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? r) as T[];

export interface SeoDupCardRow {
  mscId: string; name: string; sku: string | null; barcode: string | null; manual: boolean; supplier: string | null;
  feedProductId: string | null; stock: number | null; wooId: number | null; impressions: number; createdAt: string;
}

/** Sitede (yalnız basit ürün yayınları) adı başka bir yayınla aynı olan kartlar. */
export async function listSeoDuplicateCards(tid: string, channelId: string): Promise<SeoDupCardRow[]> {
  const rows = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    WITH pubs AS (
      SELECT p.msc_id, p.woo_product_id, lower(btrim(regexp_replace(m.name, '\s+', ' ', 'g'))) AS k
      FROM msc_publications p JOIN master_stock_cards m ON m.id = p.msc_id
      WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND p.woo_parent_id IS NULL AND m.deleted_at IS NULL),
    d AS (SELECT k FROM pubs GROUP BY k HAVING count(*) > 1 LIMIT 2000)
    SELECT m.id, m.name, m.sku, m.barcode, (m.feed_id IS NULL AND m.source_feed_product_id IS NULL) AS manual,
      s.name AS supplier, m.source_feed_product_id, m.stock, pubs.woo_product_id, coalesce(g.impressions, 0) AS impressions,
      to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at
    FROM pubs JOIN d USING (k) JOIN master_stock_cards m ON m.id = pubs.msc_id
    LEFT JOIN suppliers s ON s.id = m.supplier_id
    LEFT JOIN gsc_product_pages g ON g.channel_id = ${channelId}::uuid AND g.woo_id = pubs.woo_product_id`)));
  return rows.map((r) => ({
    mscId: String(r.id), name: String(r.name ?? ""), sku: r.sku ?? null, barcode: r.barcode ?? null, manual: !!r.manual,
    supplier: r.supplier ?? null, feedProductId: r.source_feed_product_id ?? null, stock: r.stock == null ? null : Number(r.stock),
    wooId: r.woo_product_id == null ? null : Number(r.woo_product_id), impressions: Number(r.impressions ?? 0), createdAt: String(r.created_at ?? ""),
  }));
}

export interface SeoSupplierSuggestion {
  mscId: string; name: string; sku: string | null; barcode: string | null; stock: number | null; listPrice: string | null;
  feedProductId: string; fpName: string; fpSku: string | null; fpGtin: string | null; fpPrice: string | null; fpCurrency: string | null;
  fpStock: number | null; supplier: string | null; feedName: string | null;
  /** Bu feed ürününe zaten bağlı (tedarikçi) kart — bağlamak = birleştirme. */
  ownerId: string | null; ownerName: string | null;
  match: ("name" | "barcode" | "sku")[];
}

/**
 * Sitede yayındaki MANUEL kartlar (tedarikçisiz) için havuzda aynı ad / barkod / stok kodlu, kaldırılmamış feed ürünleri.
 * Feed ürünlerinde ad/barkod dizini yok → kart değerleri dizi olarak verilip TEK taramada (hash) eşlenir (Faks ~0,5 sn).
 */
export async function listSeoSupplierSuggestions(tid: string, channelId: string): Promise<SeoSupplierSuggestion[]> {
  return withTenant(tid, async (tx) => {
    const man = rowsOf<any>(await tx.execute(sql`
      SELECT m.id, m.name, m.sku, m.barcode, m.stock, m.list_price FROM master_stock_cards m
      WHERE m.tenant_id = ${tid}::uuid AND m.deleted_at IS NULL AND m.feed_id IS NULL AND m.source_feed_product_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM supplier_products sp WHERE sp.msc_id = m.id AND sp.status = 'linked')
        AND EXISTS (SELECT 1 FROM msc_publications p WHERE p.msc_id = m.id AND p.channel_id = ${channelId}::uuid AND p.status = 'published')
      LIMIT 5000`));
    if (!man.length) return [];
    const nk = (v: unknown) => String(v ?? "").trim().toLocaleLowerCase("tr");
    const gk = (v: unknown) => String(v ?? "").replace(/\s+/g, "").replace(/^0+/, "");
    const names = [...new Set(man.map((m) => nk(m.name)).filter(Boolean))];
    const gtins = [...new Set(man.map((m) => gk(m.barcode)).filter(Boolean))];
    const skus = [...new Set(man.map((m) => nk(m.sku)).filter(Boolean))];
    const arr = (a: string[]) => sql`ARRAY[${sql.join(a.length ? a.map((x) => sql`${x}`) : [sql`''`], sql`, `)}]::text[]`;
    const fps = rowsOf<any>(await tx.execute(sql`
      SELECT fp.id, fp.name, fp.sku, fp.gtin, coalesce(fp.price_converted, fp.price)::text AS price, fp.currency, fp.stock,
        s.name AS supplier, sf.name AS feed_name, o.id AS owner_id, o.name AS owner_name
      FROM feed_products fp
      JOIN supplier_feeds sf ON sf.id = fp.feed_id
      LEFT JOIN suppliers s ON s.id = sf.supplier_id
      LEFT JOIN LATERAL (SELECT id, name FROM master_stock_cards WHERE tenant_id = ${tid}::uuid AND source_feed_product_id = fp.id AND deleted_at IS NULL LIMIT 1) o ON true
      WHERE fp.tenant_id = ${tid}::uuid AND fp.removed_at IS NULL AND (
        lower(btrim(fp.name)) = ANY(${arr(names)})
        OR ltrim(regexp_replace(coalesce(fp.gtin, ''), '\s', '', 'g'), '0') = ANY(${arr(gtins)})
        OR lower(btrim(fp.sku)) = ANY(${arr(skus)}))
      LIMIT 20000`));
    const out: SeoSupplierSuggestion[] = [];
    for (const m of man) {
      for (const f of fps) {
        const match: SeoSupplierSuggestion["match"] = [];
        if (nk(m.name) && nk(m.name) === nk(f.name)) match.push("name");
        if (gk(m.barcode) && gk(m.barcode) === gk(f.gtin)) match.push("barcode");
        if (nk(m.sku) && nk(m.sku) === nk(f.sku)) match.push("sku");
        if (!match.length) continue;
        out.push({
          mscId: String(m.id), name: String(m.name ?? ""), sku: m.sku ?? null, barcode: m.barcode ?? null, stock: m.stock == null ? null : Number(m.stock),
          listPrice: m.list_price == null ? null : String(m.list_price),
          feedProductId: String(f.id), fpName: String(f.name ?? ""), fpSku: f.sku ?? null, fpGtin: f.gtin ?? null, fpPrice: f.price ?? null,
          fpCurrency: f.currency ?? null, fpStock: f.stock == null ? null : Number(f.stock), supplier: f.supplier ?? null, feedName: f.feed_name ?? null,
          ownerId: f.owner_id ? String(f.owner_id) : null, ownerName: f.owner_name ?? null, match,
        });
      }
    }
    // Güçlü eşleşme önce: barkod > stok kodu > yalnız ad.
    const score = (s: SeoSupplierSuggestion) => (s.match.includes("barcode") ? 4 : 0) + (s.match.includes("sku") ? 2 : 0) + (s.match.includes("name") ? 1 : 0);
    return out.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, "tr"));
  });
}
