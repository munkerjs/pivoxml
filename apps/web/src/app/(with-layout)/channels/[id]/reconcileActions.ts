"use server";
// MAĞAZA DEVRALMA — TARAYICI-TABANLI KADEMELİ TARAMA. Woo'dan yalnız GET okur + havuzla eşleştirir + satırları saklar.
// Kaynak/site DEĞİŞMEZ. UI parça parça çağırır → canlı ilerleme, worker gerekmez.
import {
  getChannel, getChannelCredentials, setChannelSettings, reconcileFeedMatch,
  clearReconcileItems, insertReconcileItems, linkExistingAdoptions, getReconcileAgg, listReconcileItemsPage,
  recomputeReconcileFromPool, adoptReconcileBatch, getAdoptStats, undoAdoption, setAdoptedSiteContent, adoptSiteOnlyAsManual,
  getMasterStockCard, updateMasterStockCard, listPublicationsForMsc,
  listAdoptedForSyncPage, getAdoptedGateStats, setAdoptedGates, listActivePricingRules, insertSyncLogs, setPublicationResult,
  applyNameSimilarity, listMatchCandidates, resolveReconcileMatch, listMscsByIdsOrSkus,
  type FeedMatchRow, type ReconcileSummary, type ReconcileItemRow, type ReconcileItemInput,
  type AdoptBatchResult, type AdoptStats, type AdoptedGateStats, type AdoptedSiteContent, type MscRow, type MatchResolveView, type MatchResolveAction,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { seoMetaKeys } from "@/lib/msc/seoMeta";
import { channelSeoPlugin } from "@/lib/channels/seoPlugin";
import { isMarketplace, getMarketplaceAdapter } from "@/lib/marketplace/registry";
import { toPrRules, channelExVatPrice, channelStock, mscPricingOf } from "@/lib/msc/publishCore";
import type { DataGridQuery } from "@/components/Common/DataGrid";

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
type ScanProduct = { id: number; name: string; sku: string; price: number | null; stock: number | null; vat: number | null; category: string | null };

/** WooCommerce vergi sınıfı → oran(%) haritası. Ürün API'si sayısal KDV vermez (yalnız tax_class),
 *  oran /taxes'te durur. Sınıfsız (boş) ürünler "standard" sayılır. */
async function wooTaxMap(c: Parameters<typeof wooRequest>[0]): Promise<Record<string, number>> {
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

export async function scanReconcileBatch(channelId: string, page: number, targetMargin?: number): Promise<{ ok: boolean; nextPage: number | null; fetched: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, nextPage: null, fetched: 0, error: "Oturum yok." };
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
export async function finalizeReconcileScan(channelId: string): Promise<ReconcileSummary | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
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
      nameMismatch: agg.nameMismatch, multiSource: agg.multiSource, rejected: agg.rejected,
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
export async function adoptBatch(channelId: string, ids?: string[], zeroMargin?: boolean): Promise<{ ok: boolean; result?: AdoptBatchResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const result = await adoptReconcileBatch(tid, channelId, { ids, limit: 200, zeroMargin });
    // Devralınan YENİ MSC'lere sitedeki gerçek içeriği (açıklama/kısa açıklama/SEO/görsel/kategori) çek.
    // Best-effort: içerik çekimi başarısız olsa da devralma (fiyat/stok bağı) geçerli kalır.
    try { await pullAdoptedSiteContent(tid, channelId, result.adopted); } catch { /* içerik çekimi opsiyonel */ }
    return { ok: true, result };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Havuzda EŞLEŞMEYEN (site-only) ürünleri MANUEL MSC'ye çevirip mevcut Woo ürününe bağlar + site içeriğini çeker.
 *  scope.all=true → TÜM site-only satırlar (bir parti; istemci remaining>0 iken tekrar çağırır).
 *  scope.ids → yalnız seçilenler. Marka/Kategori/Birim/KDV kullanıcıdan gelir (site metni taksonomimize uymaz). */
export async function adoptSiteOnly(
  channelId: string, scope: { ids?: string[]; all?: boolean }, taxonomy: { brand?: string; category?: string; unit?: string; vat?: string },
): Promise<{ ok: boolean; created?: number; remaining?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!scope.all && !scope.ids?.length) return { ok: false, error: "Ürün seçilmedi." };
  try {
    const r = await adoptSiteOnlyAsManual(tid, channelId, {
      ids: scope.ids, all: scope.all, limit: 200,
      brand: taxonomy.brand || null, category: taxonomy.category || null, unit: taxonomy.unit || null, vat: taxonomy.vat || null,
    });
    try { await pullAdoptedSiteContent(tid, channelId, r.adopted); } catch { /* içerik çekimi opsiyonel */ }
    return { ok: true, created: r.created, remaining: r.remaining };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// Woo ürününden içerik/SEO/kimlik çıkarımı — hem devralma hem "Siteden Güncelle" kullanır.
const SITE_CONTENT_FIELDS = "id,name,sku,description,short_description,slug,images,categories,brands,meta_data,global_unique_id,stock_quantity,tax_class,tax_status";

/** Woo ürününün KDV oranı(%): vergiye tabi değilse 0; sınıfsız → standard; oran bilinmiyorsa null. */
function wooVatOf(p: any, taxMap: Record<string, number>): number | null {
  const taxable = String(p.tax_status ?? "taxable") === "taxable";
  if (!taxable) return 0;
  const cls = (String(p.tax_class ?? "").trim()) || "standard";
  return taxMap[cls] ?? taxMap["standard"] ?? null;
}
// GTIN/barkod ve MPN farklı Woo sürüm/eklentilerinde farklı yerlerde durur → olası anahtarları tara.
const GTIN_KEYS = ["_wc_gtin", "_global_unique_id", "hwp_var_gtin", "gtin", "barcode", "_barcode", "_gtin"];
const MPN_KEYS = ["_mpn", "mpn", "_wpm_mpn", "_wc_mpn"];
function wooProductToContent(mscId: string, p: any, seoK: ReturnType<typeof seoMetaKeys> | null, vatRate?: string | null): AdoptedSiteContent {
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
async function pullAdoptedSiteContent(tid: string, channelId: string, adoptedList: { wooId: number; mscId: string; isNew: boolean }[]): Promise<void> {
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

/** MANUEL (feed'siz) ürünü sitedeki güncel içerik/görsel/SEO/kimlik bilgisiyle günceller.
 *  Bağlı ilk WooCommerce yayınından okur. Fiyat/stok DEĞİŞMEZ (onlar bizden yönetilir);
 *  kilitli alanlar korunur; barkod/MPN yalnız boşsa yazılır. */
export async function updateMscFromSite(mscId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  if (msc.feedId || msc.sourceFeedProductId) return { ok: false, error: "Bu ürün feed kaynaklı; siteden güncelleme yalnız manuel ürünler içindir." };
  const pubs = await listPublicationsForMsc(tid, mscId);
  for (const pub of pubs) {
    if (!pub.wooProductId) continue;
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c || c.type !== "woocommerce") continue;
    try {
      const res = await wooRequest(c, `/products/${pub.wooProductId}?_fields=${SITE_CONTENT_FIELDS}`);
      if (!res.ok) return { ok: false, error: `Site ${res.status}: ürün alınamadı.` };
      const p = await res.json();
      const ch = await getChannel(tid, pub.channelId);
      const plugin = ch ? channelSeoPlugin({ settings: ch.settings }) : null;
      // KDV oranını da siteden çek (tax_class→oran); kategori zaten birleşik geliyor.
      const vat = wooVatOf(p, await wooTaxMap(c));
      await setAdoptedSiteContent(tid, [wooProductToContent(mscId, p, plugin ? seoMetaKeys(plugin) : null, vat != null ? String(vat) : null)]);
      // Min/Max stok MSC'de boşsa makul varsayılanı doldur (min=1, max=site stoğu) — site min/max sunmaz.
      const patch: { minStock?: number; maxStock?: number } = {};
      if (msc.minStock == null) patch.minStock = 1;
      if (msc.maxStock == null) { const st = p.stock_quantity != null ? Number(p.stock_quantity) : null; patch.maxStock = st != null && st > 0 ? st : 1; }
      if (Object.keys(patch).length) await updateMasterStockCard(tid, mscId, patch);
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  }
  return { ok: false, error: "Bu ürünün bağlı bir WooCommerce yayını yok." };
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
export async function fetchReconcileGrid(channelId: string, q: DataGridQuery, filter: { onlyMatched?: boolean; onlySiteOnly?: boolean; onlyLoss?: boolean; onlyLowMargin?: boolean; onlySuspicious?: boolean; onlyAdopted?: boolean; onlyNameMismatch?: boolean; onlyMultiSource?: boolean; onlyNeedsReview?: boolean; onlyRejected?: boolean; onlyAdoptable?: boolean }): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const page = await listReconcileItemsPage(tid, channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filter);
  // Devralınan satırlarda maliyet/marj/kâr ürün kartının (MSC) KENDİ net maliyetine göre gösterilir
  // (havuzun en ucuz tedarikçisi değil) — siparişlerdeki kâr hesabıyla tutarlı. Devralınmamış satırlar
  // havuz-tabanlı projeksiyon marjını korur.
  const mscIds = [...new Set(page.rows.map((r) => r.adoptedMscId).filter((v): v is string => !!v))];
  if (mscIds.length === 0) return page;
  const mscs = await listMscsByIdsOrSkus(tid, mscIds, []);
  const costById = new Map(mscs.map((m) => [m.id, mscPricingOf(m).netCostTRY]));
  const rows = page.rows.map((r) => {
    if (!r.adoptedMscId) return r;
    const nc = costById.get(r.adoptedMscId);
    if (nc == null) return r;
    const woo = r.wooPrice == null ? null : Number(r.wooPrice);
    const marginPct = nc > 0 && woo != null ? (((woo - nc) / nc) * 100).toFixed(2) : null;
    return { ...r, costTry: nc.toFixed(4), marginPct };
  });
  return { rows, total: page.total };
}

// ————————————————————————— FAZ 3: Kontrollü Fiyat/Stok Senkronu —————————————————————————
// İlk gerçek site YAZIMI bu fazdadır: önizle → (test partisi) → onayla → uygula. Kapılar feed senkronunu yönetir.

const SYNC_PAGE = 500;

export async function getSyncGateInfo(channelId: string): Promise<AdoptedGateStats | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getAdoptedGateStats(tid, channelId);
}

/** Devralınan tüm yayınların kapılarını ayarla: feed senkronunda fiyat/stok otomatik aksın mı. */
export async function setSyncGates(channelId: string, price: boolean, stock: boolean): Promise<{ ok: boolean; updated?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const fields = [...(price ? ["price"] : []), ...(stock ? ["stock"] : [])];
  try { const updated = await setAdoptedGates(tid, channelId, fields); return { ok: true, updated }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface SyncPreviewRow { pubId: string; name: string; sku: string; sitePrice: number | null; enginePrice: number; priceDiff: number; siteStock: number | null; ourStock: number }
export interface SyncPreview { total: number; priceChanges: number; stockChanges: number; avgAbsDiff: number; rows: SyncPreviewRow[] }

/** Önizleme: senkron açılırsa/uygulanırsa sitede ne değişir (motor fiyatı vs mevcut; stok dahil). SIFIR yazım. */
export async function previewAdoptedSync(channelId: string): Promise<{ ok: boolean; preview?: SyncPreview; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Kanal yok." };
  const rules = toPrRules(await listActivePricingRules(tid));
  const changed: SyncPreviewRow[] = [];
  let total = 0, priceChanges = 0, stockChanges = 0, sumAbs = 0;
  for (let off = 0; ; off += SYNC_PAGE) {
    const rows = await listAdoptedForSyncPage(tid, channelId, SYNC_PAGE, off);
    if (rows.length === 0) break;
    for (const r of rows) {
      total++;
      const exVat = channelExVatPrice(r.msc as MscRow, rules, channelId);
      const vat = parseFloat((r.msc as MscRow).vatRate ?? "") || 0;
      const engine = Number((ch.pricesTaxInclusive ? exVat * (1 + vat / 100) : exVat).toFixed(2));
      const site = r.wooPrice != null ? Number(r.wooPrice) : null;
      const diff = site != null ? engine - site : 0;
      const ourStock = channelStock(r.msc as MscRow, r.manualStock);
      const stockDiff = r.wooStock != null && ourStock !== r.wooStock;
      if (site != null && Math.abs(diff) >= 0.01) { priceChanges++; sumAbs += Math.abs(diff); }
      if (stockDiff) stockChanges++;
      if ((site != null && Math.abs(diff) >= 0.01) || stockDiff) {
        changed.push({ pubId: r.pubId, name: r.wooName, sku: r.sku, sitePrice: site, enginePrice: engine, priceDiff: diff, siteStock: r.wooStock, ourStock });
      }
    }
  }
  changed.sort((a, b) => Math.abs(b.priceDiff) - Math.abs(a.priceDiff));
  return { ok: true, preview: { total, priceChanges, stockChanges, avgAbsDiff: priceChanges ? sumAbs / priceChanges : 0, rows: changed.slice(0, 100) } };
}

/** Bir parti fiyat/stok'u SİTEYE YAZAR (bilinçli kullanıcı aksiyonu; updateFields kapısından bağımsız).
 *  İstemci döngüsü çağırır: offset ilerledikçe tüm devralınanlar işlenir. Her push channel_sync_logs'a yazılır. */
export async function pushAdoptedBatch(channelId: string, offset: number, size: number, fields: { price: boolean; stock: boolean }): Promise<{ ok: boolean; pushed?: number; failed?: number; next?: number | null; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  const ch = await getChannel(tid, channelId);
  if (!c || !ch) return { ok: false, error: "Kanal yok." };
  if (c.type !== "woocommerce") return { ok: false, error: "Faz 3 push şimdilik WooCommerce siteleri için." };
  if (!fields.price && !fields.stock) return { ok: false, error: "Fiyat ya da stok seçin." };
  const rules = toPrRules(await listActivePricingRules(tid));
  const rows = await listAdoptedForSyncPage(tid, channelId, Math.min(size, 50), offset);
  if (rows.length === 0) return { ok: true, pushed: 0, failed: 0, next: null };
  let pushed = 0, failed = 0;
  for (const r of rows) {
    const exVat = channelExVatPrice(r.msc as MscRow, rules, channelId);
    const body: Record<string, unknown> = {};
    if (fields.price) body.regular_price = exVat.toFixed(2);
    if (fields.stock) { body.manage_stock = true; body.stock_quantity = channelStock(r.msc as MscRow, r.manualStock); }
    try {
      const res = await wooRequest(c, `/products/${r.wooId}`, { method: "PUT", body: JSON.stringify(body) });
      if (res.ok) {
        pushed++;
        await insertSyncLogs(tid, [{ channelId, mscId: r.mscId, sku: r.sku || String(r.wooId), action: "price-stock", salePrice: fields.price ? Number(exVat.toFixed(2)) : null, quantity: fields.stock ? channelStock(r.msc as MscRow, r.manualStock) : null, source: "manual", note: "Devralma Faz 3 push" }]).catch(() => {});
      } else if (res.status === 404) {
        await setPublicationResult(tid, r.pubId, { wooProductId: null, status: "draft", lastPublishedAt: null });
        failed++;
      } else failed++;
    } catch { failed++; }
  }
  return { ok: true, pushed, failed, next: rows.length < Math.min(size, 50) ? null : offset + rows.length };
}

/** Bir tarama satırının SKU adaylarını (site adına benzerlikleriyle) getir — çakışma/yanlış eşleşme incelemesi. */
export async function fetchMatchCandidates(itemId: string): Promise<{ ok: boolean; view?: MatchResolveView; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { const view = await listMatchCandidates(tid, itemId); return view ? { ok: true, view } : { ok: false, error: "Satır bulunamadı." }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Eşleşmeyi çöz: onayla / reddet / sıfırla / belirli adayı seç. Devralma bu karara uyar. Siteye yazmaz. */
export async function resolveMatch(itemId: string, action: MatchResolveAction): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await resolveReconcileMatch(tid, itemId, action); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
