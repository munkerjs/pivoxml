// Pazaryeri mağaza aynası: satıcının Trendyol/Hepsiburada'daki TÜM ürünlerini sayfa sayfa okuyup mp_store_products'a yazar.
// Worker cron (30 dk) + panel "Yenile". Okuma yalnız — pazaryerine hiçbir şey YAZMAZ.
// DİKKAT: worker tsx "@/" alias'ını çözmez → yalnız relative import.
import { claimMpStoreSync, finishMpStoreSync, getChannelCredentials, setMpStoreBuybox, upsertMpStoreProducts, type ChannelCredentials, type MpStoreBuyboxInput, type MpStoreProductInput, type MpStoreStatus } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./trendyol/client";
import { hbListListings, type HbListing } from "./hepsiburada/listings";
import { setMpStoreProgress } from "./storeProgress";
import { runBuyboxPricing } from "./buyboxRun";
import { runCommissionPricing } from "./commissionPricingRun";

/* eslint-disable @typescript-eslint/no-explicit-any */

const num = (v: any): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v: any): string | null => (v == null || String(v).trim() === "" ? null : String(v).trim());
const date = (v: any): Date | null => (v == null ? null : Number.isFinite(Number(v)) ? new Date(Number(v)) : isNaN(Date.parse(v)) ? null : new Date(v));

/** Trendyol v2 ürün (içerik + varyantlar) → ayna satırları. unapproved = onay bekleyen/reddedilen listeden geldi. */
export function mapTrendyolContent(p: any, unapproved = false): MpStoreProductInput[] {
  const variants: any[] = Array.isArray(p?.variants) && p.variants.length ? p.variants : [p];
  return variants.map((v) => {
    const qty = Number(v?.stock?.quantity ?? v?.quantity ?? 0) || 0;
    const rejectReasons: string[] = ([] as any[]).concat(p?.rejectReasonDetails ?? v?.rejectReasonDetails ?? p?.rejectReasons ?? [])
      .map((r) => (typeof r === "string" ? r : r?.rejectReason ?? r?.reason ?? r?.rejectReasonDetail ?? "")).filter(Boolean);
    let status: MpStoreStatus; let reason: string | null = null;
    if (unapproved) { status = rejectReasons.length || p?.rejected ? "rejected" : "pending"; reason = rejectReasons.join(" · ") || null; }
    else if (v?.blacklisted) { status = "blacklisted"; reason = str(v?.blacklistReason); }
    else if (v?.archived) status = "archived";
    else if (v?.locked) { status = "locked"; reason = str(v?.lockReason); }
    else if (v?.onSale) status = qty > 0 ? "on_sale" : "out_of_stock";
    else status = "off_sale";
    const img = Array.isArray(p?.images) && p.images[0]?.url ? String(p.images[0].url) : null;
    return {
      barcode: String(v?.barcode ?? p?.barcode ?? "").trim(),
      title: String(p?.title ?? ""),
      stockCode: str(v?.stockCode ?? p?.stockCode),
      brand: str(p?.brand?.name ?? p?.brand),
      category: str(p?.category?.name ?? p?.categoryName),
      image: img,
      productUrl: str(v?.productUrl ?? p?.productUrl),
      salePrice: num(v?.price?.salePrice ?? v?.salePrice),
      listPrice: num(v?.price?.listPrice ?? v?.listPrice),
      quantity: qty,
      vatRate: num(v?.vatRate ?? p?.vatRate),
      commission: num(v?.commission),
      status, statusReason: reason,
      contentId: str(p?.contentId ?? p?.productContentId),
      modifiedAt: date(v?.sellerModifiedDate ?? p?.lastModifiedDate ?? p?.lastUpdateDate),
    };
  }).filter((x) => x.barcode);
}

/** Hepsiburada listing → ayna satırı (anahtar merchantSku = panel yayınlarındaki externalSku). */
export function mapHbListing(l: HbListing): MpStoreProductInput {
  let status: MpStoreStatus; let reason: string | null = null;
  if (l.isLocked) { status = "locked"; reason = l.lockReasons.join(" · ") || null; }
  else if (l.isSuspended) { status = "off_sale"; reason = "Askıda"; }
  else if (!l.isSalable) status = "off_sale";
  else status = l.availableStock > 0 ? "on_sale" : "out_of_stock";
  return {
    barcode: (l.merchantSku || l.hepsiburadaSku).trim(), title: l.productName, stockCode: l.hepsiburadaSku || null,
    brand: null, category: null, image: null,
    productUrl: l.hepsiburadaSku ? `https://www.hepsiburada.com/-p-${encodeURIComponent(l.hepsiburadaSku)}` : null,
    salePrice: l.price, listPrice: null, quantity: l.availableStock, vatRate: null, commission: null,
    status, statusReason: reason, contentId: l.hepsiburadaSku || null, modifiedAt: null,
  };
}

const TY_PAGE = 100;
const MAX_PAGES = 400; // 40.000 ürün emniyet sınırı

/** Trendyol v2 listesini sayfa sayfa okur (approved + unapproved). 10.000'i aşan listede nextPageToken'a geçer. */
async function* trendyolPages(c: ChannelCredentials, onTotal?: (n: number) => void): AsyncGenerator<MpStoreProductInput[]> {
  let known = 0;
  const sid = tySellerId(c);
  for (const kind of ["approved", "unapproved"] as const) {
    let page = 0; let token: string | null = null;
    for (let n = 0; n < MAX_PAGES; n++) {
      const sp = new URLSearchParams({ size: String(TY_PAGE) });
      if (token) sp.set("nextPageToken", token); else sp.set("page", String(page));
      const res = await tyRequest(c, `/product/sellers/${sid}/products/${kind}?${sp}`);
      if (!res.ok) throw new Error(`Trendyol ${kind} ürün listesi: ${await tyError(res)}`);
      const j = (await res.json()) as any;
      const content: any[] = Array.isArray(j?.content) ? j.content : [];
      if (n === 0 && Number(j?.totalElements) > 0) { known += Number(j.totalElements); onTotal?.(known); }
      yield content.flatMap((p) => mapTrendyolContent(p, kind === "unapproved"));
      const totalPages = Number(j?.totalPages ?? 0);
      if (!content.length) break;
      page++;
      if (page * TY_PAGE >= 10_000) { token = str(j?.nextPageToken); if (!token) break; }
      else if (totalPages && page >= totalPages) break;
      else if (content.length < TY_PAGE) break;
    }
  }
}

async function* hepsiburadaPages(c: ChannelCredentials, onTotal?: (n: number) => void): AsyncGenerator<MpStoreProductInput[]> {
  for (let n = 0, offset = 0; n < MAX_PAGES; n++) {
    const r = await hbListListings(c, offset, 100);
    if (n === 0 && r.total) onTotal?.(r.total);
    yield r.items.map(mapHbListing);
    offset += r.items.length;
    if (r.items.length < 100 || (r.total && offset >= r.total)) break;
  }
}

/** Trendyol buybox yanıtı → ayna satırları (bizim sıramız, kazanan fiyat, ikinci fiyat, çok satıcı). */
export function mapTrendyolBuybox(j: any): MpStoreBuyboxInput[] {
  const arr: any[] = Array.isArray(j?.buyboxInfo) ? j.buyboxInfo : [];
  return arr.filter((x) => x?.barcode).map((x) => ({
    barcode: String(x.barcode), order: num(x.buyboxOrder), price: num(x.buyboxPrice),
    second: num(x.secondBuyboxPrice), multi: x.hasMultipleSeller == null ? null : !!x.hasMultipleSeller,
  }));
}

/** Satıştaki ürünlerin buybox durumunu 10'arlı okur (Trendyol sınırı). Hata turu bozmaz (buybox ek bilgi). */
async function trendyolBuybox(tenantId: string, channelId: string, c: ChannelCredentials, barcodes: string[]): Promise<void> {
  const sid = tySellerId(c);
  let buf: MpStoreBuyboxInput[] = [];
  for (let i = 0; i < barcodes.length; i += 10) {
    const res = await tyRequest(c, `/product/sellers/${sid}/products/buybox-information`, { method: "POST", body: JSON.stringify({ barcodes: barcodes.slice(i, i + 10) }) });
    if (!res.ok) { console.warn("[mp-store] buybox", res.status, (await tyError(res)).slice(0, 160)); break; }
    buf.push(...mapTrendyolBuybox(await res.json().catch(() => ({}))));
    if (buf.length >= 200) { await setMpStoreBuybox(tenantId, channelId, buf); buf = []; }
    if (i % 100 === 0) await setMpStoreProgress(channelId, { phase: "buybox", done: Math.min(i + 10, barcodes.length), total: barcodes.length });
  }
  if (buf.length) await setMpStoreBuybox(tenantId, channelId, buf);
}

export type MpStoreRefreshResult = { ok: true; seen: number } | { ok: false; error: string; busy?: boolean };

/** Kanalın aynasını baştan tazeler (aynı anda tek çalışır). Pazaryerine yazmaz. */
export async function refreshMpStore(tenantId: string, channelId: string): Promise<MpStoreRefreshResult> {
  const c = await getChannelCredentials(tenantId, channelId);
  if (!c) return { ok: false, error: "Kanal bulunamadı." };
  if (c.type !== "trendyol" && c.type !== "hepsiburada") return { ok: false, error: "Bu pazaryeri için mağaza listesi desteklenmiyor." };
  const startedAt = await claimMpStoreSync(tenantId, channelId);
  if (!startedAt) return { ok: false, error: "Liste zaten yenileniyor.", busy: true };
  let seen = 0;
  let total: number | null = null;
  try {
    await setMpStoreProgress(channelId, { phase: "products", done: 0, total: null });
    const onTotal = (n: number) => { total = n; };
    const pages = c.type === "trendyol" ? trendyolPages(c, onTotal) : hepsiburadaPages(c, onTotal);
    const onSale: string[] = [];
    for await (const rows of pages) {
      await upsertMpStoreProducts(tenantId, channelId, rows); seen += rows.length;
      for (const r of rows) if (r.status === "on_sale" || r.status === "out_of_stock") onSale.push(r.barcode);
      await setMpStoreProgress(channelId, { phase: "products", done: seen, total: total != null ? Math.max(total, seen) : null });
    }
    await finishMpStoreSync(tenantId, channelId, startedAt, { ok: true, seen });
    // Buybox liste tamamlandıktan SONRA (liste hemen görünsün); yalnız Trendyol (HB'nin buybox ucu ayrı, ileride).
    if (c.type === "trendyol" && onSale.length) {
      await setMpStoreProgress(channelId, { phase: "buybox", done: 0, total: onSale.length });
      await trendyolBuybox(tenantId, channelId, c, onSale).catch((e) => console.warn("[mp-store] buybox", (e as Error).message));
    }
    // Buybox'a göre otomatik fiyat (kanal ayarında açıksa; kapalıysa eski otomatik fiyatları temizler).
    // Komisyona göre fiyat (açıksa) ÖNCE: buybox kararı bu marjlı "normal" fiyatı temel alır.
    if (c.type === "trendyol") await runCommissionPricing(tenantId, channelId).catch((e) => console.warn("[mp-store] komisyon fiyat", (e as Error).message));
    if (c.type === "trendyol") await runBuyboxPricing(tenantId, channelId).catch((e) => console.warn("[mp-store] buybox fiyat", (e as Error).message));
    await setMpStoreProgress(channelId, { phase: "done", done: seen, total: seen });
    return { ok: true, seen };
  } catch (e) {
    const error = (e as Error).message || "Bilinmeyen hata";
    await setMpStoreProgress(channelId, { phase: "error", done: seen, total, error }).catch(() => {});
    await finishMpStoreSync(tenantId, channelId, startedAt, { ok: false, error }).catch(() => {});
    return { ok: false, error };
  }
}
