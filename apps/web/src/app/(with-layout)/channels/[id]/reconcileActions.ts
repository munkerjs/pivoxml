"use server";
// MAĞAZA DEVRALMA — TARAYICI-TABANLI KADEMELİ TARAMA. Woo'dan yalnız GET okur + havuzla eşleştirir + satırları saklar.
// Kaynak/site DEĞİŞMEZ. UI parça parça çağırır → canlı ilerleme, worker gerekmez.
import {
  getChannel, getChannelCredentials, setChannelSettings, reconcileFeedMatch,
  clearReconcileItems, insertReconcileItems, getReconcileAgg, listReconcileItemsPage,
  recomputeReconcileFromPool, adoptReconcileBatch, getAdoptStats, undoAdoption,
  type FeedMatchRow, type ReconcileSummary, type ReconcileItemRow, type ReconcileItemInput,
  type AdoptBatchResult, type AdoptStats,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { isMarketplace, getMarketplaceAdapter } from "@/lib/marketplace/registry";
import type { DataGridQuery } from "@/components/common/DataGrid";

/* eslint-disable @typescript-eslint/no-explicit-any */

const BATCH_PAGES = 3; // her çağrıda 3 Woo sayfası (300 ürün) → ~2-3 sn, canlı ilerleme.

/** Taramayı başlat: eski satırları temizle + durumu 'running' yap. */
export async function beginReconcileScan(channelId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch || (ch.type !== "woocommerce" && !isMarketplace(ch.type))) return { ok: false, error: "Bu kanal tipinde devralma desteklenmiyor." };
  try {
    await clearReconcileItems(tid, channelId);
    await setChannelSettings(tid, channelId, { reconcile: { status: "running", startedAt: new Date().toISOString(), fetched: 0 } });
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bir parça (BATCH_PAGES sayfa) tara: oku → eşleştir → sakla → ilerlemeyi güncelle.
 * targetMargin = feed/tedarikçide varsayılan kâr marjı YOKSA önerilen fiyat için kullanılacak yedek marj (%). */
export async function scanReconcileBatch(channelId: string, page: number, targetMargin?: number): Promise<{ ok: boolean; nextPage: number | null; fetched: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, nextPage: null, fetched: 0, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, nextPage: null, fetched: 0, error: "Kimlik yok." };

  const products: { id: number; name: string; sku: string; price: number | null; stock: number | null }[] = [];
  let more = true;
  // PAZARYERİ (Trendyol vb.): adapter ile oku; eşleşme anahtarı BARKOD; fiyat KDV-HARİÇ nete çevrilir
  // (havuz maliyeti KDV hariç — marj ancak böyle doğru; adopt geri-hesabı da bu net fiyatı kullanır).
  if (isMarketplace(c.type)) {
    try {
      const adapter = getMarketplaceAdapter(c.type);
      for (let p = page; p < page + BATCH_PAGES; p++) {
        const r = await adapter.fetchProducts(c, p - 1, 100); // adapter sayfaları 0-tabanlı
        for (const x of r.items) {
          const vat = x.vatRate ?? 20;
          const net = x.salePrice != null ? x.salePrice / (1 + vat / 100) : null;
          products.push({ id: x.id, name: x.title, sku: (x.barcode || x.stockCode || "").trim(), price: net, stock: x.quantity });
        }
        if (r.items.length < 100 || p * 100 >= r.total) { more = false; break; }
      }
    } catch (e) { return { ok: false, nextPage: null, fetched: 0, error: "Pazaryerinden okunamadı: " + (e as Error).message }; }
    return finishScanBatch(tid, channelId, page, products, more, targetMargin);
  }
  try {
    for (let p = page; p < page + BATCH_PAGES; p++) {
      const res = await wooRequest(c, `/products?per_page=100&page=${p}`);
      if (!res.ok) return { ok: false, nextPage: null, fetched: 0, error: `Woo ${res.status}: ${(await res.text().catch(() => "")).slice(0, 150)}` };
      const arr = (await res.json()) as any[];
      if (!Array.isArray(arr) || arr.length === 0) { more = false; break; }
      for (const x of arr) products.push({
        id: Number(x.id), name: String(x.name ?? ""), sku: String(x.sku ?? "").trim(),
        price: x.price !== "" && x.price != null ? Number(x.price) : null,
        stock: x.stock_quantity != null ? Number(x.stock_quantity) : null,
      });
      if (arr.length < 100) { more = false; break; }
    }
  } catch (e) { return { ok: false, nextPage: null, fetched: 0, error: "Woo'ya bağlanılamadı: " + (e as Error).message }; }

  return finishScanBatch(tid, channelId, page, products, more, targetMargin);
}

/** Ortak kuyruk: okunanları havuzla eşleştir + sakla + ilerlemeyi güncelle (Woo + pazaryeri). */
async function finishScanBatch(
  tid: string, channelId: string, page: number,
  products: { id: number; name: string; sku: string; price: number | null; stock: number | null }[],
  more: boolean, targetMargin?: number,
): Promise<{ ok: boolean; nextPage: number | null; fetched: number; error?: string }> {
  const skus = [...new Set(products.map((p) => p.sku).filter(Boolean))];
  let map: Record<string, FeedMatchRow> = {};
  try { if (skus.length) map = await reconcileFeedMatch(tid, skus); } catch (e) { return { ok: false, nextPage: null, fetched: 0, error: "Eşleştirme hatası: " + (e as Error).message }; }
  const rows: ReconcileItemInput[] = products.map((p) => {
    const m = p.sku ? map[p.sku] : undefined;
    let marginPct: number | null = null;
    if (m && m.costTry != null && m.costTry > 0 && p.price != null) marginPct = ((p.price - m.costTry) / m.costTry) * 100;
    // Önerilen satış = net maliyet × (1 + bizim marj%). Marj = feed/tedarikçi varsayılanı, yoksa kullanıcı hedef marjı.
    // Devralınca uygulanacak fiyat (KDV hariç, kuru-çalışma önizlemesi).
    const feedMarginPct = m?.marginPct ?? (targetMargin != null && Number.isFinite(targetMargin) ? targetMargin : null);
    const proposedPrice = m && m.costTry != null && feedMarginPct != null ? m.costTry * (1 + feedMarginPct / 100) : null;
    return { wooId: p.id, wooName: p.name, sku: p.sku, wooPrice: p.price, wooStock: p.stock, matched: !!m, feedName: m?.feedName ?? null, feedSku: m?.feedSku ?? null, costTry: m?.costTry ?? null, listTry: m?.listTry ?? null, marginPct, feedMarginPct, proposedPrice, supplierCount: m?.supplierCount ?? 0 };
  });
  await insertReconcileItems(tid, channelId, rows);

  const prev = (await getChannel(tid, channelId))?.settings?.reconcile;
  const fetched = (prev?.fetched ?? 0) + products.length;
  await setChannelSettings(tid, channelId, { reconcile: { status: "running", fetched } });
  return { ok: true, nextPage: more ? page + BATCH_PAGES : null, fetched };
}

/** Tarama bittiğinde özet hesapla (medyan dahil) + durumu 'done' yap. */
export async function finalizeReconcileScan(channelId: string): Promise<ReconcileSummary | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const agg = await getReconcileAgg(tid, channelId);
  const summary: ReconcileSummary = {
    status: "done", finishedAt: new Date().toISOString(),
    total: agg.total, matched: agg.matched, siteOnly: agg.siteOnly, profitable: agg.profitable,
    breakeven: agg.breakeven, loss: agg.loss, suspicious: agg.suspicious,
    avgMarginPct: agg.avgMarginPct, medianMarginPct: agg.medianMarginPct,
  };
  await setChannelSettings(tid, channelId, { reconcile: summary });
  return summary;
}

/** Hata/iptal durumunda durumu işaretle. */
export async function failReconcileScan(channelId: string, error: string): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await setChannelSettings(tid, channelId, { reconcile: { status: "error", finishedAt: new Date().toISOString(), error } });
}

/** Son taramayı SİTEYE DOKUNMADAN havuzdan yeniden hesapla (Woo isteği yok) + özeti tazele. */
export async function refreshReconcileFromPool(channelId: string, targetMargin?: number): Promise<{ ok: boolean; summary?: ReconcileSummary; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    await recomputeReconcileFromPool(tid, channelId, targetMargin ?? null);
    const agg = await getReconcileAgg(tid, channelId);
    if (agg.total === 0) return { ok: false, error: "Kayıtlı tarama yok — önce siteyi bir kez tarayın." };
    const summary: ReconcileSummary = {
      status: "done", finishedAt: new Date().toISOString(),
      total: agg.total, matched: agg.matched, siteOnly: agg.siteOnly, profitable: agg.profitable,
      breakeven: agg.breakeven, loss: agg.loss, suspicious: agg.suspicious,
      avgMarginPct: agg.avgMarginPct, medianMarginPct: agg.medianMarginPct,
    };
    await setChannelSettings(tid, channelId, { reconcile: summary });
    return { ok: true, summary };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kaydedilmiş tarama durumu/özeti. */
export async function getReconcileStatus(channelId: string): Promise<ReconcileSummary | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  return ch?.settings?.reconcile ?? null;
}

/* ============ FAZ 2 — DEVRALMA (siteye SIFIR yazım; yalnız bizim DB) ============ */

/** Bir parti devral (istemci döngüsü çağırır). ids verilirse yalnız o satırlar (şüpheli filtresi uygulanmaz). */
export async function adoptBatch(channelId: string, ids?: string[]): Promise<{ ok: boolean; result?: AdoptBatchResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const result = await adoptReconcileBatch(tid, channelId, { ids, limit: 200 });
    return { ok: true, result };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Devralma durum sayıları (kartlar). */
export async function getAdoptInfo(channelId: string): Promise<AdoptStats | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  try { return await getAdoptStats(tid, channelId); } catch { return null; }
}

/** Devralmayı geri al (siteye dokunmadan; bu kanalın devralma bağları + devralmada oluşan MSC'ler). */
export async function undoAdopt(channelId: string): Promise<{ ok: boolean; removedPublications?: number; removedMscs?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const r = await undoAdoption(tid, channelId);
    return { ok: true, removedPublications: r.removedPublications, removedMscs: r.removedMscs };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kaydedilmiş tarama satırları (DataGrid fetcher). */
export async function fetchReconcileGrid(channelId: string, q: DataGridQuery, filter: { onlyMatched?: boolean; onlySiteOnly?: boolean; onlyLoss?: boolean; onlyLowMargin?: boolean; onlySuspicious?: boolean; onlyAdopted?: boolean }): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listReconcileItemsPage(tid, channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filter);
}
