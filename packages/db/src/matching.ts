import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const THRESHOLD = 0.5; // trigram benzerlik eşiği

/** Yayınlanan MSC'ler için barkod + trigram aday çiftleri üretir ve merge_suggestions'a yazar (pending).
 *  KURAL: Eşleştirme yalnız FEED'LER ARASI — aday, MSC'nin mevcut kaynak feed'lerinden farklı bir feed'de olmalı.
 *  Aynı feed içindeki başka ürünler (ör. bir ürünün renk varyantları) asla aday değildir. */
export async function scanMergeCandidates(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      WITH published AS (
        SELECT DISTINCT m.id, m.barcode, m.brand, m.name, m.feed_id
        FROM master_stock_cards m
        JOIN msc_publications p ON p.msc_id = m.id AND p.woo_product_id IS NOT NULL
      ),
      cand AS (
        SELECT pm.id AS msc_id, fp.id AS cand_fp, 'barcode'::merge_suggestion_method AS method, 1.0::numeric AS score
        FROM published pm
        JOIN feed_products fp
          ON fp.gtin IS NOT NULL AND fp.gtin = pm.barcode AND fp.removed_at IS NULL
         AND fp.feed_id IS DISTINCT FROM pm.feed_id
         AND NOT EXISTS (SELECT 1 FROM msc_sources s2 WHERE s2.msc_id = pm.id AND s2.feed_id = fp.feed_id)
        WHERE pm.barcode IS NOT NULL AND length(pm.barcode) > 3
        UNION
        SELECT pm.id, fp.id, 'trigram'::merge_suggestion_method, round(similarity(lower(pm.name), lower(fp.name))::numeric, 3)
        FROM published pm
        JOIN feed_products fp
          ON fp.removed_at IS NULL
         AND fp.feed_id IS DISTINCT FROM pm.feed_id
         AND NOT EXISTS (SELECT 1 FROM msc_sources s3 WHERE s3.msc_id = pm.id AND s3.feed_id = fp.feed_id)
         AND lower(coalesce(fp.brand,'')) = lower(coalesce(pm.brand,''))
         AND pm.brand IS NOT NULL AND pm.brand <> ''
         AND similarity(lower(pm.name), lower(fp.name)) >= ${THRESHOLD}
      )
      INSERT INTO merge_suggestions (tenant_id, msc_id, candidate_feed_product_id, method, score, status)
      SELECT ${tenantId}::uuid, c.msc_id, c.cand_fp, c.method, c.score, 'pending'
      FROM cand c
      WHERE NOT EXISTS (SELECT 1 FROM msc_sources s WHERE s.feed_product_id = c.cand_fp)
      ON CONFLICT (msc_id, candidate_feed_product_id) DO NOTHING
    `);
    return (res as unknown as { rowCount?: number }).rowCount ?? 0;
  });
}
