// Otomatik tazeleme (worker, gece, opt-in): bayat ürün verisini yeniden toplar ve yayında olduğu sitelerde günceller.
// Kaynak platforma göre: Amazon sayfası (scrape.do kredisi harcanabilir), Etsy / eBay resmi API (ilan kalkmışsa unavailable_since).
// Teklif ürünü (0192) kendi sayfası olmasa da tazelenir; ardından ANA ürünün yayınları güncellenir (sitedeki platform düğmesi /
// "mevcut değil" durumu doğru kalsın). Kredi/istek bütçesi: tenant'ın günlük sınırı. Her ürün bağımsız → deploy'da yarıda kalsa da
// tutarlı (kalan ertesi gece). Göreli import (worker).
import { getAffiliateProduct, listAffiliateProductsToRefresh, listAffiliatePublications } from "@velocity/db";
import { scrapeAffiliateProduct } from "./importProduct";
import { publishAffiliateProduct } from "./publish";

export interface RefreshStats { checked: number; scraped: number; failed: number; republished: number; publishFailed: number }

export async function runAffiliateRefresh(tenantId: string, opts: { olderThanDays: number; limit: number; pauseMs?: number }): Promise<RefreshStats> {
  const out: RefreshStats = { checked: 0, scraped: 0, failed: 0, republished: 0, publishFailed: 0 };
  const ids = await listAffiliateProductsToRefresh(tenantId, Math.max(1, opts.olderThanDays), Math.max(1, Math.min(500, opts.limit)));
  // Bu turda yayınları güncellenen ürünler. Teklif tazelenince ana ürün YİNE gönderilir (teklifin yeni durumu düğmeye yansısın).
  const done = new Set<string>();
  const republish = async (productId: string, force = false) => {
    if (done.has(productId) && !force) return;
    done.add(productId);
    const pubs = (await listAffiliatePublications(tenantId, productId)).filter((p) => p.status === "published");
    for (const p of pubs) {
      const pr = await publishAffiliateProduct(tenantId, productId, p.channelId).catch(() => ({ ok: false }));
      if (pr.ok) out.republished++; else out.publishFailed++;
    }
  };
  for (const id of ids) {
    out.checked++;
    const r = await scrapeAffiliateProduct(tenantId, id).catch(() => ({ ok: false }));
    if (r.ok) out.scraped++; else out.failed++;
    // Toplama başarısız olsa da (ör. 404 → "mevcut değil") sitelere güncel durum gitsin.
    await republish(id);
    const primaryId = (await getAffiliateProduct(tenantId, id).catch(() => null))?.product.primaryId;
    if (primaryId) await republish(primaryId, true);
    if (opts.pauseMs) await new Promise((res) => setTimeout(res, opts.pauseMs));
  }
  return out;
}
