// Site aynası senkronu + feed üretimi (worker). Siteye küçük sayfalarla (100) ve host-throttle altında gider;
// hostingte uzun süren tek bir istek yoktur. Göreli import (worker-safe).
import { gunzipSync, gzipSync } from "node:zlib";
import {
  getChannel, getChannelCredentials, ensureSiteFeed, setSiteFeedSync, markSiteFeedDirty, markSiteFeedGenerated,
  listPlatformFeedsForBuild, savePlatformFeedOutput, getPlatformFeedSnapshot, insertPlatformFeedChanges, prunePlatformFeedHits, upsertSiteProducts, pruneSiteProducts, countSiteProducts, listSiteProducts, listSiteFeedEnrichment, deleteSiteProducts,
  type ChannelCredentials,
} from "@velocity/db";
import { wooRequest } from "../woo/client";
import { buildCategoryPaths, wooToRow, validGtin, type CategoryPaths, type WooJson } from "./mapWoo";
import { buildPlatformFeed, type FeedBuild } from "./build";
import { diffSnapshots, type Snapshot } from "./changes";
import { sanitizeFilters, sanitizeRules, sanitizeSettings, type FeedPlatform } from "./platform";
import type { SiteProductRow } from "./types";
import { connection } from "../feeds/queue";
import { refreshKey } from "./notify";

const PRODUCT_FIELDS = "id,type,status,catalog_visibility,purchasable,sku,global_unique_id,name,description,short_description,permalink,images,regular_price,sale_price,price,on_sale,tax_class,stock_status,stock_quantity,categories,brands,attributes,meta_data,date_modified_gmt,variations";
const VARIATION_FIELDS = "id,status,purchasable,sku,global_unique_id,description,permalink,image,regular_price,sale_price,price,on_sale,tax_class,stock_status,stock_quantity,attributes,meta_data,date_modified_gmt";

async function getJson<T>(c: ChannelCredentials, path: string): Promise<{ data: T; totalPages: number }> {
  const r = await wooRequest(c, path, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`Woo ${r.status}: ${path.split("?")[0]}`);
  const data = (await r.json()) as T;
  // X-WP-TotalPages bazı hosting/önbellek katmanlarında 0/eksik döner (Lider'de görüldü) → ona GÜVENME:
  // sayfa dolu (100) geldiği sürece devam et; başlık yalnız daha büyükse ipucu olarak kullanılır.
  const header = Number(r.headers.get("x-wp-totalpages") ?? "0") || 0;
  const full = Array.isArray(data) && data.length >= 100;
  return { data, totalPages: full ? Math.max(header, Number.MAX_SAFE_INTEGER) : 0 };
}
async function categoryPaths(c: ChannelCredentials): Promise<CategoryPaths> {
  const all: { id: number; name: string; parent: number }[] = [];
  for (let page = 1; page <= 200; page++) {
    const { data, totalPages } = await getJson<{ id: number; name: string; parent: number }[]>(c, `/products/categories?per_page=100&page=${page}&_fields=id,name,parent`);
    all.push(...data);
    if (page >= totalPages || !data.length) break;
  }
  return buildCategoryPaths(all);
}
async function taxRates(c: ChannelCredentials): Promise<Record<string, number>> {
  try {
    const { data } = await getJson<{ rate: string; class: string }[]>(c, "/taxes?per_page=100&_fields=rate,class");
    const out: Record<string, number> = {};
    for (const t of data) { const k = t.class === "standard" ? "" : t.class; const r = Number(t.rate); if (Number.isFinite(r) && !(k in out)) out[k] = r; }
    return out;
  } catch { return {}; } // vergi ucu kapalıysa: kanal "KDV dahil" ayarına güvenilir
}
async function variationsOf(c: ChannelCredentials, parent: WooJson, cats: CategoryPaths): Promise<SiteProductRow[]> {
  const rows: SiteProductRow[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, totalPages } = await getJson<WooJson[]>(c, `/products/${parent.id}/variations?per_page=100&page=${page}&_fields=${VARIATION_FIELDS}`);
    rows.push(...data.map((v) => wooToRow({ ...v, parent_id: parent.id }, cats, "variation")));
    if (page >= totalPages || !data.length) break;
  }
  return rows;
}
/** Bir sayfa ürünü (+ varyasyonları) aynaya yazar. */
async function ingest(tid: string, channelId: string, c: ChannelCredentials, products: WooJson[], cats: CategoryPaths): Promise<number> {
  const rows: SiteProductRow[] = [];
  for (const p of products) {
    rows.push(wooToRow(p, cats));
    if (p.type === "variable") rows.push(...await variationsOf(c, p, cats));
  }
  await upsertSiteProducts(tid, channelId, rows);
  return rows.length;
}

async function context(tid: string, channelId: string) {
  const ch = await getChannel(tid, channelId);
  const c = await getChannelCredentials(tid, channelId);
  if (!ch || !c || c.type !== "woocommerce") throw new Error("Yalnız WooCommerce siteleri için feed üretilir.");
  return { ch, c };
}

/** Tam senkron: yayındaki tüm ürünleri okur, sitede artık olmayanları aynadan siler (0/çok-düşük okuma korumalı). */
export async function fullSync(tid: string, channelId: string): Promise<{ products: number; pruned: number }> {
  const { c } = await context(tid, channelId);
  const started = new Date();
  const [cats, rates] = await Promise.all([categoryPaths(c), taxRates(c)]);
  let products = 0;
  for (let page = 1; page <= 2000; page++) {
    const { data, totalPages } = await getJson<WooJson[]>(c, `/products?status=publish&per_page=100&page=${page}&orderby=id&order=asc&_fields=${PRODUCT_FIELDS}`);
    products += await ingest(tid, channelId, c, data, cats);
    if (page >= totalPages || !data.length) break;
  }
  const before = await countSiteProducts(tid, channelId);
  let pruned = 0;
  // Güvenlik ağı: site 0 ürün ya da mevcudun %10'undan azını döndürdüyse (limit/hata/bakım) silme YAPMA.
  if (products > 0 && products >= before * 0.1) pruned = await pruneSiteProducts(tid, channelId, started);
  await setSiteFeedSync(tid, channelId, { fullSyncedAt: started, incrementalSyncedAt: started, syncError: products > 0 ? null : "Site 0 ürün döndürdü; ayna korunarak silme yapılmadı.", taxRates: rates });
  await markSiteFeedDirty(tid, channelId);
  return { products, pruned };
}

/** Değişen-ürün senkronu: son turdan beri değişenler (10 dk örtüşmeli; taslağa alınanlar da gelir → feed atlar). */
export async function incrementalSync(tid: string, channelId: string, since: Date): Promise<{ products: number }> {
  const { c } = await context(tid, channelId);
  const started = new Date();
  const cats = await categoryPaths(c);
  const after = new Date(since.getTime() - 10 * 60_000).toISOString().slice(0, 19);
  let products = 0;
  for (let page = 1; page <= 500; page++) {
    const { data, totalPages } = await getJson<WooJson[]>(c, `/products?status=any&modified_after=${after}&dates_are_gmt=true&per_page=100&page=${page}&_fields=${PRODUCT_FIELDS}`);
    products += await ingest(tid, channelId, c, data, cats);
    if (page >= totalPages || !data.length) break;
  }
  await setSiteFeedSync(tid, channelId, { incrementalSyncedAt: started, syncError: null });
  if (products > 0) await markSiteFeedDirty(tid, channelId);
  return { products };
}

const catMemo = new Map<string, { paths: CategoryPaths; at: number }>();
/** Kategori yolları 30 dk önbellekli (tazeleme işi her seferinde tüm kategori ağacını çekmesin). */
async function cachedCategoryPaths(channelId: string, c: ChannelCredentials): Promise<CategoryPaths> {
  const hit = catMemo.get(channelId);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.paths;
  const paths = await categoryPaths(c);
  catMemo.set(channelId, { paths, at: Date.now() });
  return paths;
}
/** Bildirilen ürünleri (webhook / pivoxml yazımı) siteden tazeler: 100'erli tek istek; dönmeyen (silinmiş/çöp) aynadan düşer. */
export async function refreshProducts(tid: string, channelId: string): Promise<{ refreshed: number; removed: number }> {
  const { c } = await context(tid, channelId);
  const raw = (await connection.spop(refreshKey(channelId), 500)) as string[] | null;
  const ids = [...new Set((raw ?? []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!ids.length) return { refreshed: 0, removed: 0 };
  try {
    const cats = await cachedCategoryPaths(channelId, c);
    let refreshed = 0; const seen = new Set<number>();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data } = await getJson<WooJson[]>(c, `/products?include=${chunk.join(",")}&status=any&per_page=100&_fields=${PRODUCT_FIELDS}`);
      data.forEach((p) => seen.add(p.id));
      refreshed += await ingest(tid, channelId, c, data, cats);
    }
    const missing = ids.filter((id) => !seen.has(id));
    const removed = missing.length ? await deleteSiteProducts(tid, channelId, missing) : 0;
    await markSiteFeedDirty(tid, channelId);
    return { refreshed, removed };
  } catch (e) {
    // Site o an erişilemezse id'ler kaybolmasın: kuyruğa geri koy (sonraki tur dener).
    await connection.sadd(refreshKey(channelId), ...ids.map(String)).catch(() => {});
    throw e;
  }
}

/** Feed üretim bağlamı: ayna + pivoxml tamamlama + site ayarları (önizleme de kullanır). */
export async function loadFeedContext(tid: string, channelId: string) {
  const { ch } = await context(tid, channelId);
  const feed = await ensureSiteFeed(tid, channelId);
  const rows = (await listSiteProducts(tid, channelId)) as SiteProductRow[];
  const enrich = new Map((await listSiteFeedEnrichment(tid, channelId)).map((e) => [e.wooId, { brand: e.brand, gtin: validGtin(e.barcode), orderStep: e.orderIncrement, weight: e.weight, freeShipping: e.freeShipping, askPrice: e.askPrice }]));
  const threshold = Number(ch.settings?.freeShipping?.threshold ?? 0);
  const cfg = { siteName: ch.name, siteUrl: ch.storeUrl, pricesTaxInclusive: ch.pricesTaxInclusive, taxRates: feed.settings.taxRates ?? {}, siteFreeShippingMin: threshold > 0 ? threshold : 0,
    siteShippingCost: Number(ch.settings?.freeShipping?.cost ?? 0) > 0 ? Number(ch.settings?.freeShipping?.cost) : null, currency: "TRY" };
  return { rows, enrich, cfg };
}
/** Feed tanımı (DB jsonb) → doğrulanmış özellik. */
export const specOf = (f: { platform: string; settings: unknown; filters: unknown; rules: unknown }) => ({
  platform: (["google", "meta", "akakce"].includes(f.platform) ? f.platform : "google") as FeedPlatform,
  settings: sanitizeSettings(f.settings as object), filters: sanitizeFilters(f.filters as object), rules: sanitizeRules(f.rules),
});
/** Kanalın tüm açık platform feedlerini aynadan üretir (ayna bir kez okunur), gzip'leyip saklar. */
export async function regenerateSiteFeed(tid: string, channelId: string): Promise<{ feeds: number; items: number }> {
  const generatedAt = new Date();
  const feeds = await listPlatformFeedsForBuild(tid, channelId);
  if (!feeds.length) { await markSiteFeedGenerated(tid, channelId, generatedAt); return { feeds: 0, items: 0 }; }
  const { rows, enrich, cfg } = await loadFeedContext(tid, channelId);
  let items = 0;
  for (const f of feeds) {
    let out: FeedBuild;
    try { out = buildPlatformFeed(rows, cfg, specOf(f), enrich); }
    catch (e) { await savePlatformFeedOutput(tid, f.id, { gz: null, stats: {}, generatedAt, error: ((e as Error).message || "Üretim hatası").slice(0, 300) }); continue; }
    const gz = gzipSync(Buffer.from(out.xml, "utf8"), { level: 9 });
    // Değişiklik günlüğü: önceki üretimin özetiyle fark (ilk üretimde özet yok → günlük yazılmaz). Hata üretimi bozmaz.
    let changes = 0;
    try {
      const prevBuf = await getPlatformFeedSnapshot(tid, f.id);
      if (prevBuf) {
        const prev = JSON.parse(gunzipSync(prevBuf).toString("utf8")) as Snapshot;
        const diff = diffSnapshots(prev, out.snapshot, out.skipReasons);
        if (diff.length) await insertPlatformFeedChanges(tid, f.id, diff, generatedAt);
        changes = diff.length;
      }
    } catch (e) { console.error("[site-feed-changes]", f.id, (e as Error).message); }
    await prunePlatformFeedHits(tid, f.id).catch(() => {}); // erişim günlüğü 90 gün
    const snapshotGz = gzipSync(Buffer.from(JSON.stringify(out.snapshot), "utf8"));
    await savePlatformFeedOutput(tid, f.id, { gz, snapshotGz, generatedAt, error: null, stats: { products: rows.length, items: out.items, skipped: out.skipped, bytes: Buffer.byteLength(out.xml), changes } });
    items += out.items;
  }
  await markSiteFeedGenerated(tid, channelId, generatedAt);
  return { feeds: feeds.length, items };
}
