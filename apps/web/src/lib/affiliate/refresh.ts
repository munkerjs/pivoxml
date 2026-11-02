// Otomatik tazeleme (worker, gece, opt-in): bayat ürün verisini yeniden toplar ve yayında olduğu sitelerde günceller.
// Kredi/istek bütçesi: tenant'ın günlük sınırı (scrape.do kullanılıyorsa her ürün ~1 kredi). Her ürün bağımsız →
// deploy'da yarıda kalsa da tutarlı (kalan ertesi gece). Göreli import (worker).
import { listAffiliateProductsToRefresh, listAffiliatePublications } from "@velocity/db";
import { scrapeAffiliateProduct } from "./importProduct";
import { publishAffiliateProduct } from "./publish";

export interface RefreshStats { checked: number; scraped: number; failed: number; republished: number; publishFailed: number }

export async function runAffiliateRefresh(tenantId: string, opts: { olderThanDays: number; limit: number; pauseMs?: number }): Promise<RefreshStats> {
  const out: RefreshStats = { checked: 0, scraped: 0, failed: 0, republished: 0, publishFailed: 0 };
  const ids = await listAffiliateProductsToRefresh(tenantId, Math.max(1, opts.olderThanDays), Math.max(1, Math.min(500, opts.limit)));
  for (const id of ids) {
    out.checked++;
    const r = await scrapeAffiliateProduct(tenantId, id).catch(() => ({ ok: false }));
    if (r.ok) out.scraped++; else out.failed++;
    // Toplama başarısız olsa da (ör. 404 → "mevcut değil") sitelere güncel durum gitsin.
    const pubs = (await listAffiliatePublications(tenantId, id)).filter((p) => p.status === "published");
    for (const p of pubs) {
      const pr = await publishAffiliateProduct(tenantId, id, p.channelId).catch(() => ({ ok: false }));
      if (pr.ok) out.republished++; else out.publishFailed++;
    }
    if (opts.pauseMs) await new Promise((res) => setTimeout(res, opts.pauseMs));
  }
  return out;
}
