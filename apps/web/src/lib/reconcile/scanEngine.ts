// MAĞAZA DEVRALMA — TAM TARAMA. Woo'dan TÜM ürünleri okur (yalnız GET), havuzla eşleştirir, sonuçları saklar.
// Kaynak/site DEĞİŞMEZ. Worker içinde çalışır (zaman aşımı yok).
import {
  getChannel, getChannelCredentials, setChannelSettings, reconcileFeedMatch,
  clearReconcileItems, insertReconcileItems, type ReconcileItemInput, type FeedMatchRow,
} from "@velocity/db";
import { wooRequest } from "@/lib/woo/client";

/* eslint-disable @typescript-eslint/no-explicit-any */

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export async function runReconcileScan(tenantId: string, channelId: string): Promise<{ ok: boolean; total?: number; matched?: number; error?: string }> {
  const ch = await getChannel(tenantId, channelId);
  if (!ch || ch.type !== "woocommerce") return { ok: false, error: "Woo sitesi değil" };
  const c = await getChannelCredentials(tenantId, channelId);
  if (!c) return { ok: false, error: "Kimlik yok" };
  await setChannelSettings(tenantId, channelId, { reconcile: { status: "running", startedAt: new Date().toISOString() } });

  try {
    // 1) TÜM Woo ürünlerini oku (sayfalı, tavan yok).
    const products: { id: number; name: string; sku: string; price: number | null; stock: number | null }[] = [];
    for (let page = 1; page <= 1000; page++) {
      const res = await wooRequest(c, `/products?per_page=100&page=${page}`);
      if (!res.ok) throw new Error(`Woo ${res.status}`);
      const arr = (await res.json()) as any[];
      if (!Array.isArray(arr) || arr.length === 0) break;
      for (const p of arr) products.push({
        id: Number(p.id), name: String(p.name ?? ""), sku: String(p.sku ?? "").trim(),
        price: p.price !== "" && p.price != null ? Number(p.price) : null,
        stock: p.stock_quantity != null ? Number(p.stock_quantity) : null,
      });
      if (arr.length < 100) break;
    }

    // 2) SKU'ları parça parça havuzla eşleştir.
    const matchMap: Record<string, FeedMatchRow> = {};
    const skus = [...new Set(products.map((p) => p.sku).filter(Boolean))];
    for (let i = 0; i < skus.length; i += 1000) {
      Object.assign(matchMap, await reconcileFeedMatch(tenantId, skus.slice(i, i + 1000)));
    }

    // 3) Satırları oluştur + özet.
    const rows: ReconcileItemInput[] = [];
    const margins: number[] = [];
    let matched = 0, profitable = 0, loss = 0, marginSum = 0;
    for (const p of products) {
      const m = p.sku ? matchMap[p.sku] : undefined;
      let marginPct: number | null = null;
      if (m && m.costTry != null && m.costTry > 0 && p.price != null) {
        marginPct = ((p.price - m.costTry) / m.costTry) * 100;
        margins.push(marginPct); marginSum += marginPct;
        if (marginPct > 0) profitable++; else loss++;
      }
      if (m) matched++;
      rows.push({
        wooId: p.id, wooName: p.name, sku: p.sku, wooPrice: p.price, wooStock: p.stock,
        matched: !!m, feedName: m?.feedName ?? null, feedSku: m?.feedSku ?? null,
        costTry: m?.costTry ?? null, listTry: m?.listTry ?? null, marginPct, supplierCount: m?.supplierCount ?? 0,
      });
    }

    // 4) Sakla (önce temizle, sonra parça parça ekle).
    await clearReconcileItems(tenantId, channelId);
    for (let i = 0; i < rows.length; i += 500) await insertReconcileItems(tenantId, channelId, rows.slice(i, i + 500));

    await setChannelSettings(tenantId, channelId, { reconcile: {
      status: "done", finishedAt: new Date().toISOString(),
      total: products.length, matched, siteOnly: products.length - matched,
      profitable, loss, avgMarginPct: margins.length ? marginSum / margins.length : null, medianMarginPct: median(margins),
    } });
    return { ok: true, total: products.length, matched };
  } catch (e) {
    await setChannelSettings(tenantId, channelId, { reconcile: { status: "error", finishedAt: new Date().toISOString(), error: (e as Error).message } });
    return { ok: false, error: (e as Error).message };
  }
}
