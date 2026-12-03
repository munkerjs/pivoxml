// MAĞAZA DEVRALMA çekirdeği — WORKER-GÜVENLİ (göreli import; "use server" DEĞİL). Panel eylemleri (reconcileActions.ts)
// ve zamanlı otomatik devralma (reconcile/auto.ts, worker) aynı kodu kullanır. Siteden yalnız OKUR.
import {
  getChannel, getChannelCredentials, setChannelSettings, reconcileFeedMatch, insertReconcileItems, linkExistingAdoptions,
  getReconcileAgg, applyNameSimilarity, setAdoptedSiteContent,
  type FeedMatchRow, type ReconcileSummary, type ReconcileItemInput, type AdoptedSiteContent,
} from "@velocity/db";
import { wooRequest } from "../woo/client";
import { seoMetaKeys } from "../msc/seoMeta";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { isMarketplace, getMarketplaceAdapter } from "../marketplace/registry";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const BATCH_PAGES = 3; // her çağrıda 3 Woo sayfası (300 ürün) → ~2-3 sn, canlı ilerleme.

/** Bir parça (BATCH_PAGES sayfa) tara: oku → eşleştir → sakla → ilerlemeyi güncelle.
 * targetMargin = feed/tedarikçide varsayılan kâr marjı YOKSA önerilen fiyat için kullanılacak yedek marj (%). */
type ScanProduct = { id: number; name: string; sku: string; price: number | null; stock: number | null; vat: number | null; category: string | null };

/** WooCommerce vergi sınıfı → oran(%) haritası. Ürün API'si sayısal KDV vermez (yalnız tax_class),
 *  oran /taxes'te durur. Sınıfsız (boş) ürünler "standard" sayılır. */
export async function wooTaxMap(c: Parameters<typeof wooRequest>[0]): Promise<Record<string, number>> {
  const map: Record<string, number> = {};
  try {
    const res = await wooRequest(c, `/taxes?per_page=100`);
    if (!res.ok) return map;
    const arr = (await res.json()) as any[];
    if (!Array.isArray(arr)) return map;
    for (const t of arr) {
      const cls = (String(t.class ?? "standard").trim()) || "standard";
      const rate = parseFloat(String(t.rate));
      if (!isNaN(rate) && !(cls in map)) map[cls] = rate; // sınıf başına ilk oran
    }
  } catch { /* vergi okunamadıysa vat null kalır (batch opts fallback devreye girer) */ }
  return map;
}

export async function scanReconcilePages(tid: string, channelId: string, page: number, targetMargin?: number): Promise<{ ok: boolean; nextPage: number | null; fetched: number; error?: string }> {
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, nextPage: null, fetched: 0, error: "Kimlik yok." };

  const products: ScanProduct[] = [];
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
          products.push({ id: x.id, name: x.title, sku: (x.barcode || x.stockCode || "").trim(), price: net, stock: x.quantity, vat, category: null });
        }
        if (r.items.length < 100 || p * 100 >= r.total) { more = false; break; }
      }
    } catch (e) { return { ok: false, nextPage: null, fetched: 0, error: "Pazaryerinden okunamadı: " + (e as Error).message }; }
    return finishScanBatch(tid, channelId, page, products, more, targetMargin);
  }
  try {
    const taxMap = await wooTaxMap(c); // vergi sınıfı → oran(%)
    for (let p = page; p < page + BATCH_PAGES; p++) {
      const res = await wooRequest(c, `/products?per_page=100&page=${p}`);
      if (!res.ok) return { ok: false, nextPage: null, fetched: 0, error: `Woo ${res.status}: ${(await res.text().catch(() => "")).slice(0, 150)}` };
      const arr = (await res.json()) as any[];
      if (!Array.isArray(arr) || arr.length === 0) { more = false; break; }
      for (const x of arr) {
        // KDV: vergiye tabi değilse 0; değilse tax_class oranı (sınıfsız → standard).
        const taxable = String(x.tax_status ?? "taxable") === "taxable";
        const cls = (String(x.tax_class ?? "").trim()) || "standard";
        const vat = !taxable ? 0 : (taxMap[cls] ?? taxMap["standard"] ?? null);
        // Kategori: tüm kategori adları "," ile birleştirilir.
        const category = Array.isArray(x.categories)
          ? (x.categories.map((k: any) => String(k?.name ?? "").trim()).filter(Boolean).join(", ") || null)
          : null;
        products.push({
          id: Number(x.id), name: String(x.name ?? ""), sku: String(x.sku ?? "").trim(),
          price: x.price !== "" && x.price != null ? Number(x.price) : null,
          stock: x.stock_quantity != null ? Number(x.stock_quantity) : null,
          vat, category,
        });
      }
      if (arr.length < 100) { more = false; break; }
    }
  } catch (e) { return { ok: false, nextPage: null, fetched: 0, error: "Woo'ya bağlanılamadı: " + (e as Error).message }; }

  return finishScanBatch(tid, channelId, page, products, more, targetMargin);
}

/** Ortak kuyruk: okunanları havuzla eşleştir + sakla + ilerlemeyi güncelle (Woo + pazaryeri). */
async function finishScanBatch(
  tid: string, channelId: string, page: number,
  products: ScanProduct[],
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
    return { wooId: p.id, wooName: p.name, sku: p.sku, wooPrice: p.price, wooStock: p.stock, wooVat: p.vat, wooCategory: p.category, matched: !!m, feedName: m?.feedName ?? null, feedSku: m?.feedSku ?? null, costTry: m?.costTry ?? null, listTry: m?.listTry ?? null, marginPct, feedMarginPct, proposedPrice, supplierCount: m?.supplierCount ?? 0 };
  });
  await insertReconcileItems(tid, channelId, rows);

  const prev = (await getChannel(tid, channelId))?.settings?.reconcile;
  const fetched = (prev?.fetched ?? 0) + products.length;
  await setChannelSettings(tid, channelId, { reconcile: { status: "running", fetched } });
  return { ok: true, nextPage: more ? page + BATCH_PAGES : null, fetched };
}

/** Tarama bittiğinde özet hesapla (medyan dahil) + durumu 'done' yap. */
export async function finalizeReconcileFor(tid: string, channelId: string): Promise<ReconcileSummary> {
  // KRİTİK: taramada reconcile satırları sıfırlandığı için, bu kanalda zaten yayında (devralınmış) olan
  // ürünlerin devralma bağını msc_publications'tan geri doldur — yoksa zaten devralınanlar tekrar "aday"
  // görünür ve yeniden devralınırsa duplice olur.
  await linkExistingAdoptions(tid, channelId);
  await applyNameSimilarity(tid, channelId); // isim benzerliği (yanlış eşleşme sezgisi) — agg'den ÖNCE
  const agg = await getReconcileAgg(tid, channelId);
  const summary: ReconcileSummary = {
    status: "done", finishedAt: new Date().toISOString(),
    total: agg.total, matched: agg.matched, siteOnly: agg.siteOnly, profitable: agg.profitable,
    breakeven: agg.breakeven, loss: agg.loss, suspicious: agg.suspicious,
    nameMismatch: agg.nameMismatch, multiSource: agg.multiSource, rejected: agg.rejected,
    avgMarginPct: agg.avgMarginPct, medianMarginPct: agg.medianMarginPct,
  };
  await setChannelSettings(tid, channelId, { reconcile: summary });
  return summary;
}

// Woo ürününden içerik/SEO/kimlik çıkarımı — hem devralma hem "Siteden Güncelle" kullanır.
export const SITE_CONTENT_FIELDS = "id,name,sku,description,short_description,slug,images,categories,brands,meta_data,global_unique_id,stock_quantity,tax_class,tax_status";

/** Woo ürününün KDV oranı(%): vergiye tabi değilse 0; sınıfsız → standard; oran bilinmiyorsa null. */
export function wooVatOf(p: any, taxMap: Record<string, number>): number | null {
  const taxable = String(p.tax_status ?? "taxable") === "taxable";
  if (!taxable) return 0;
  const cls = (String(p.tax_class ?? "").trim()) || "standard";
  return taxMap[cls] ?? taxMap["standard"] ?? null;
}
// GTIN/barkod ve MPN farklı Woo sürüm/eklentilerinde farklı yerlerde durur → olası anahtarları tara.
const GTIN_KEYS = ["_wc_gtin", "_global_unique_id", "hwp_var_gtin", "gtin", "barcode", "_barcode", "_gtin"];
const MPN_KEYS = ["_mpn", "mpn", "_wpm_mpn", "_wc_mpn"];
export function wooProductToContent(mscId: string, p: any, seoK: ReturnType<typeof seoMetaKeys> | null, vatRate?: string | null): AdoptedSiteContent {
  const metaArr: { key: string; value: unknown }[] = Array.isArray(p.meta_data) ? p.meta_data : [];
  const metaGet = (key: string): string | null => { const m = metaArr.find((x) => x.key === key); return m && m.value != null && m.value !== "" ? String(m.value) : null; };
  const metaFirst = (keys: string[]): string | null => { for (const k of keys) { const v = metaGet(k); if (v) return v; } return null; };
  const focus = seoK ? metaGet(seoK.focus) : null;
  return {
    mscId,
    name: typeof p.name === "string" ? p.name : null,
    sku: typeof p.sku === "string" && p.sku ? p.sku : null,
    longDescription: typeof p.description === "string" ? p.description : null,
    shortDescription: typeof p.short_description === "string" ? p.short_description : null,
    images: Array.isArray(p.images) ? p.images.map((im: any) => String(im?.src ?? "")).filter(Boolean) : null,
    category: Array.isArray(p.categories) ? (p.categories.map((k: any) => String(k?.name ?? "").trim()).filter(Boolean).join(", ") || null) : null,
    vatRate: vatRate ?? null,
    brand: Array.isArray(p.brands) && p.brands[0]?.name ? String(p.brands[0].name) : null,
    barcode: (typeof p.global_unique_id === "string" && p.global_unique_id) || metaFirst(GTIN_KEYS),
    modelNo: metaFirst(MPN_KEYS),
    sefUrl: typeof p.slug === "string" ? p.slug : null,
    metaTitle: seoK ? metaGet(seoK.title) : null,
    metaDescription: seoK ? metaGet(seoK.description) : null,
    metaKeywords: focus ? focus.split(",").map((s) => s.trim()).filter(Boolean) : null,
  };
}

/** Devralınan yeni MSC'lere WooCommerce ürününün içerik/SEO/görsel verisini yazar (sitedeki veri esas).
 *  Yalnız WooCommerce; barkodla eşlenen mevcut MSC'lere DOKUNMAZ (başka kaynağın içeriğini bozmamak için). */
export async function pullAdoptedSiteContent(tid: string, channelId: string, adoptedList: { wooId: number; mscId: string; isNew: boolean }[]): Promise<void> {
  const newOnes = adoptedList.filter((a) => a.isNew && a.wooId > 0);
  if (newOnes.length === 0) return;
  const c = await getChannelCredentials(tid, channelId);
  const ch = await getChannel(tid, channelId);
  if (!c || !ch || c.type !== "woocommerce") return; // içerik çekimi şimdilik yalnız WooCommerce siteleri
  const plugin = channelSeoPlugin({ settings: ch.settings });
  const seoK = plugin ? seoMetaKeys(plugin) : null;
  const byWoo = new Map(newOnes.map((a) => [a.wooId, a.mscId]));
  const ids = [...byWoo.keys()];
  const items: AdoptedSiteContent[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await wooRequest(c, `/products?include=${chunk.join(",")}&per_page=100&_fields=${SITE_CONTENT_FIELDS}`);
    if (!res.ok) continue;
    const arr = (await res.json()) as any[];
    if (!Array.isArray(arr)) continue;
    for (const p of arr) {
      const mscId = byWoo.get(Number(p.id));
      if (mscId) items.push(wooProductToContent(mscId, p, seoK));
    }
  }
  if (items.length) await setAdoptedSiteContent(tid, items);
}
