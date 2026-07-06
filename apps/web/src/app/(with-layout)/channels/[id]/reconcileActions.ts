"use server";
// MAĞAZA DEVRALMA — KURU ÇALIŞMA (DRY-RUN). Hiçbir yazma yapmaz: yalnız Woo'dan GET okur + havuzla eşleştirir.
import { getChannelCredentials, getChannel, reconcileFeedMatch, type FeedMatchRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ReconcileMatch {
  wooId: number; wooName: string; sku: string; wooPrice: number | null; wooStock: number | null;
  feedName: string | null; feedSku: string | null; costTry: number | null; currency: string | null; supplierCount: number;
  realizedMarginPct: number | null; // (wooPrice - costTry)/costTry ; TL bazında (feed priceConverted)
}
export interface ReconcileReport {
  ok: boolean; error?: string;
  totalWoo: number; capped: boolean;
  withSku: number; noSku: number;
  matchedCount: number; siteOnlyCount: number;
  profitable: number; loss: number; avgMarginPct: number | null;
  matched: ReconcileMatch[]; // en fazla 200 örnek, marj artan (önce zarar)
}

const MAX_PAGES = 40; // güvenlik tavanı: 40 × 100 = 4000 ürün

/** Woo'daki mevcut ürünleri çekip havuzla eşleştirir; kârlılık raporu üretir. HİÇBİR VERİ DEĞİŞTİRMEZ. */
export async function dryRunReconcile(channelId: string): Promise<ReconcileReport> {
  const empty: ReconcileReport = { ok: false, totalWoo: 0, capped: false, withSku: 0, noSku: 0, matchedCount: 0, siteOnlyCount: 0, profitable: 0, loss: 0, avgMarginPct: null, matched: [] };
  const tid = await currentTenantId();
  if (!tid) return { ...empty, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ...empty, error: "Site bulunamadı." };
  if (ch.type !== "woocommerce") return { ...empty, error: "Devralma yalnızca WooCommerce siteleri için." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ...empty, error: "Site kimlik bilgileri yok." };

  // 1) Woo ürünlerini oku (salt-okunur, sayfalı).
  const products: { id: number; name: string; sku: string; price: number | null; stock: number | null }[] = [];
  let capped = false;
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await wooRequest(c, `/products?per_page=100&page=${page}&status=publish`);
      if (!res.ok) return { ...empty, error: `Woo ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
      const arr = (await res.json()) as any[];
      if (!Array.isArray(arr) || arr.length === 0) break;
      for (const p of arr) products.push({
        id: Number(p.id), name: String(p.name ?? ""), sku: String(p.sku ?? "").trim(),
        price: p.price !== "" && p.price != null ? Number(p.price) : null,
        stock: p.stock_quantity != null ? Number(p.stock_quantity) : null,
      });
      if (arr.length < 100) break;
      if (page === MAX_PAGES) capped = true;
    }
  } catch (e) { return { ...empty, error: "Woo'ya bağlanılamadı: " + (e as Error).message }; }

  const withSkuList = products.filter((p) => p.sku);
  const keys = withSkuList.map((p) => p.sku);

  // 2) Havuzla eşleştir (salt-okunur).
  let matchMap: Record<string, FeedMatchRow> = {};
  try { matchMap = await reconcileFeedMatch(tid, keys); } catch (e) { return { ...empty, error: "Eşleştirme hatası: " + (e as Error).message }; }

  // 3) Rapor.
  const matched: ReconcileMatch[] = [];
  let profitable = 0, loss = 0, marginSum = 0, marginN = 0;
  for (const p of withSkuList) {
    const m = matchMap[p.sku];
    if (!m) continue;
    let realizedMarginPct: number | null = null;
    if (m.costTry != null && m.costTry > 0 && p.price != null) {
      realizedMarginPct = ((p.price - m.costTry) / m.costTry) * 100;
      marginSum += realizedMarginPct; marginN++;
      if (realizedMarginPct > 0) profitable++; else loss++;
    }
    matched.push({
      wooId: p.id, wooName: p.name, sku: p.sku, wooPrice: p.price, wooStock: p.stock,
      feedName: m.feedName, feedSku: m.feedSku, costTry: m.costTry, currency: m.currency, supplierCount: m.supplierCount,
      realizedMarginPct,
    });
  }
  matched.sort((a, b) => (a.realizedMarginPct ?? 1e9) - (b.realizedMarginPct ?? 1e9)); // önce zarar edenler

  return {
    ok: true,
    totalWoo: products.length, capped,
    withSku: withSkuList.length, noSku: products.length - withSkuList.length,
    matchedCount: matched.length, siteOnlyCount: products.length - matched.length,
    profitable, loss, avgMarginPct: marginN ? marginSum / marginN : null,
    matched: matched.slice(0, 200),
  };
}
