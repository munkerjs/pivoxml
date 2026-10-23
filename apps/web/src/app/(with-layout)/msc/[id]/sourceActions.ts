"use server";
import { getMasterStockCard, listMscsByIdsOrSkus, getFeedProduct, getFeed, getSupplier, getSupplierProductByMsc, searchFeedProductsForLink, linkMscToFeedProduct, type FeedProductLinkHit, type FeedSourceConflict, type AuditEventInput, logAuditEvents } from "@velocity/db";
import { getCompetitionGroup, findCompetitionGroupIdForMsc, type CompetitionMemberDetail } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { resyncPublishedFull } from "./publishActions";

// Tedarikçi Kaynağı = ürünün geldiği tek kaynak: feed/tedarikçi VEYA dükkân paneli (portal) + net maliyet + stok.
export interface SourceInfo {
  sourceKind: "feed" | "shop"; supplierName: string; feedName: string; productName: string; gtin: string | null;
  currency: string; listPrice: string; netCostTRY: number; stock: number;
}

export interface BulkSourceTarget { id: string; name: string; sku: string | null; barcode: string | null }

/** Toplu bağlama penceresi için seçilen kartları tekrar doğrula; kaynaklı/çöpteki kartları işleme alma. */
export async function getBulkSourceTargets(mscIds: string[]): Promise<{ ok: boolean; rows?: BulkSourceTarget[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = [...new Set(mscIds.filter(Boolean))];
  if (ids.length > 500) return { ok: false, error: "Toplu kaynak bağlama bir seferde en fazla 500 ürün destekler. Seçimi küçültüp tekrar deneyin." };
  const cards = await listMscsByIdsOrSkus(tid, ids, []);
  const rows: BulkSourceTarget[] = [];
  for (let i = 0; i < cards.length; i += 20) {
    const chunk = cards.slice(i, i + 20);
    const supplierProducts = await Promise.all(chunk.map((msc) => getSupplierProductByMsc(tid, msc.id)));
    for (let j = 0; j < chunk.length; j++) {
      const msc = chunk[j];
      if ((msc as typeof msc & { deletedAt?: Date | null }).deletedAt || msc.sourceFeedProductId || msc.feedId || msc.supplierId || supplierProducts[j]) continue;
      rows.push({ id: msc.id, name: msc.name, sku: msc.sku ?? null, barcode: msc.barcode ?? null });
    }
  }
  return { ok: true, rows };
}

/** Ürünün kaynağı: feed'den (sourceFeedProductId) ya da dükkân panelinden (kataloğa alınmışsa). Yoksa null. */
export async function getProductSource(mscId: string): Promise<SourceInfo | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return null;
  const pricing = mscPricingOf(msc);
  const base = {
    productName: msc.name, gtin: msc.barcode ?? null,
    currency: msc.costCurrency ?? "TRY", listPrice: msc.listPrice ?? "0", netCostTRY: pricing.netCostTRY, stock: msc.stock ?? 0,
  };

  if (msc.sourceFeedProductId) {
    let supplierName = "Kaynak Feed", feedName = "—";
    const fp = await getFeedProduct(tid, msc.sourceFeedProductId);
    if (fp) {
      const feed = await getFeed(tid, fp.feedId);
      feedName = feed?.name ?? "—";
      if (feed?.supplierId) { const sup = await getSupplier(tid, feed.supplierId); supplierName = sup?.name ?? feedName; }
    }
    return { sourceKind: "feed", supplierName, feedName, ...base };
  }

  // Feed kaynağı yoksa: dükkân panelinden (portal) kataloğa alınmış olabilir.
  const shopProd = await getSupplierProductByMsc(tid, mscId);
  if (shopProd) return { sourceKind: "shop", supplierName: shopProd.shopName, feedName: "Dükkân Paneli", ...base };
  return null;
}

/** Elle kaynak bağlama: SKU/barkod/ad ile feed'lerde ara (boş sorgu = ürünün kendi SKU'su). */
export async function searchLinkableFeeds(mscId: string, query: string): Promise<{ ok: boolean; usedQuery?: string; hits?: FeedProductLinkHit[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  let q = (query ?? "").trim();
  if (!q) { const msc = await getMasterStockCard(tid, mscId); q = (msc?.sku || msc?.barcode || "").trim(); }
  if (!q) return { ok: true, usedQuery: "", hits: [] };
  const hits = await searchFeedProductsForLink(tid, q, 25);
  return { ok: true, usedQuery: q, hits };
}

/** Eski kartı yetim bırakmadan kaynak aktarımı için, başka MSC'ye bağlı olmayan alternatifleri ara. */
export async function searchReplacementFeeds(mscId: string, query: string): Promise<{ ok: boolean; hits?: FeedProductLinkHit[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const q = (query ?? "").trim();
  if (!q) return { ok: true, hits: [] };
  return { ok: true, hits: await searchFeedProductsForLink(tid, q, 25, true) };
}

/** Seçilen feed ürününü bu MSC'ye kaynak olarak bağla + fiyatı feed'den tazele + yayınlı sitelere anında gönder. */
export async function linkFeedSource(mscId: string, feedProductId: string, transferFromMscId?: string, replacementFeedProductId?: string, mergeDuplicate = false): Promise<{ ok: boolean; error?: string; listPrice?: string | null; synced?: number; failed?: number; conflict?: FeedSourceConflict; mergedMscId?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const before = await getMasterStockCard(tid, mscId);
    const previousOwner = transferFromMscId ? await getMasterStockCard(tid, transferFromMscId) : null;
    const feedProduct = await getFeedProduct(tid, feedProductId);
    const r = await linkMscToFeedProduct(tid, mscId, feedProductId, transferFromMscId, replacementFeedProductId, mergeDuplicate);
    if (!r.ok) return r; // Çakışma varsa iki ürünün etkisi onay penceresinde özetlenir.
    // Kaynak bağlama ve kart birleştirme ürün değişiklik geçmişinde izlenebilir olsun.
    try {
      const userId = await currentUserId();
      const feed = feedProduct ? await getFeed(tid, feedProduct.feedId) : null;
      const supplier = feed?.supplierId ? await getSupplier(tid, feed.supplierId) : null;
      const changes = [
        { field: "sourceFeedProductId", label: "Tedarikçi kaynağı", from: before?.sourceFeedProductId ?? null, to: feedProductId },
        { field: "feedId", label: "Feed", from: before?.feedId ?? null, to: feedProduct?.feedId ?? null },
        { field: "supplierId", label: "Tedarikçi", from: before?.supplierId ?? null, to: feed?.supplierId ?? feedProduct?.supplierId ?? null },
        { field: "listPrice", label: "Liste fiyatı", from: before?.listPrice ?? null, to: r.listPrice ?? null },
        { field: "stock", label: "Stok", from: before?.stock == null ? null : String(before.stock), to: feedProduct?.stock == null ? null : String(feedProduct.stock) },
      ];
      const events: AuditEventInput[] = [{ userId, action: r.mergedMscId ? "msc.source.merge" : "msc.source.link", entity: "msc", entityId: mscId,
        meta: { name: before?.name ?? feedProduct?.name ?? "Ürün", changes, note: `Tedarikçi: ${supplier?.name ?? feed?.name ?? "—"}; feed: ${feed?.name ?? "—"}${r.mergedMscId ? `; birleştirilen eski kart: ${r.mergedMscId}` : ""}` } }];
      if (r.mergedMscId) events.push({ userId, action: "msc.source.merged-away", entity: "msc", entityId: r.mergedMscId,
        meta: { name: previousOwner?.name ?? "Eski kaynak kartı", changes: [{ field: "deletedAt", label: "Kart durumu", from: "Kaynaklı", to: "Geri alınabilir çöp kutusu" }], note: `Kart ${mscId} ile birleştirildi; yayınları hedef karta taşındı ve bu kart geri alınabilir çöp kutusuna alındı.` } });
      await logAuditEvents(tid, events);
    } catch { /* Audit hatası başarılı kaynak bağlamasını geri aldırmamalı. */ }
    // Fiyat feed'den tazelendi → yayınlı site/pazaryerlerine anında gönder (bundan sonraki güncellemeleri feed senkronu yapar).
    const syncs = await Promise.all([mscId, ...(r.previousOwnerId ? [r.previousOwnerId] : [])].map((id) => resyncPublishedFull(id).catch(() => ({ ok: false, updated: 0, failed: 0 }))));
    return { ok: true, listPrice: r.listPrice, synced: syncs.reduce((sum, sync) => sum + sync.updated, 0), failed: syncs.reduce((sum, sync) => sum + sync.failed, 0), mergedMscId: r.mergedMscId };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Bağlama başarısız." };
  }
}

/** Rekabet Analizi'nde bu kartın kaynağıyla eşleşen diğer tedarikçi ürünleri (net maliyet, min. adet, stok). */
export async function getSourceAlternatives(mscId: string): Promise<{ groupId: string; confidence: string; members: CompetitionMemberDetail[] } | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const gid = await findCompetitionGroupIdForMsc(tid, mscId);
  if (!gid) return null;
  const d = await getCompetitionGroup(tid, gid);
  return d ? { groupId: gid, confidence: d.group.confidence, members: d.members } : null;
}
