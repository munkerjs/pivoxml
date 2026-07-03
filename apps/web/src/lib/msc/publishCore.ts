// MSC yayın/senkron ortak çekirdeği — OTURUMDAN BAĞIMSIZ (tid parametreyle gelir).
// Hem server action'lar (publishActions.ts) hem worker (feed pipeline) buradan çağırır.
// Fiyat/stok/alan-süzme mantığı TEK yerde durur ki her platformda (Woo, Smart, gelecekteki) aynı davransın.
import {
  getChannelCredentials, getMasterStockCard, listPublicationsForMsc, listActivePricingRules, setPublicationResult, listMscSources,
  type PricingRuleRow, type ChannelCredentials, type MscRow,
} from "@velocity/db";
// NOT: worker (tsx) `@/` alias'ını çözmüyor → bu zincirde relative import kullan.
import { wooRequest } from "../woo/client";
import { smartRequest } from "../smartstore/client";
import { computeMscPricing, type MarginType } from "./pricing";
import { applyPricingRules, type PrRule } from "./pricingRules";
import { resolvePriceSource, resolveStock, type Source, type PriceStrategy, type StockStrategy } from "./activeSource";
import type { MscSourceRow } from "@velocity/db";

/** MscSourceRow (DB) → saf Source. Feed'in "İskonto Kullan" ayarı kapalıysa iskontolar yok sayılır. */
export function toSource(r: MscSourceRow): Source {
  const listPrice = parseFloat(r.listPrice ?? "") || 0;
  const conv = parseFloat(r.priceConverted ?? "") || 0;
  const fx = r.currency && r.currency !== "TRY" && listPrice > 0 && conv > 0 ? conv / listPrice : 1;
  const discounts = r.discountsEnabled
    ? [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map((d) => parseFloat(d ?? "") || 0)
    : [];
  return {
    feedProductId: r.feedProductId, listPrice, costCurrency: r.currency ?? "TRY", fxRate: fx,
    discounts, stock: r.stock ?? 0, isPrimary: r.isPrimary, priority: r.priority,
  };
}

/** SmartStore'da SKU ile ürünü bulur (varsa Id döner). */
export async function smartFindBySku(c: ChannelCredentials, sku: string): Promise<number | null> {
  const filter = encodeURIComponent(`Sku eq '${sku.replace(/'/g, "''")}'`);
  const res = await smartRequest(c, `/Products?$filter=${filter}&$top=1&$select=Id`);
  if (!res.ok) return null;
  const j = (await res.json()) as { value?: { Id?: number }[] };
  return j.value?.[0]?.Id ?? null;
}

/** DB kural satırlarını saf motor formatına çevirir. */
export function toPrRules(rules: PricingRuleRow[]): PrRule[] {
  return rules.map((r) => ({
    id: r.id, name: r.name, channelId: r.channelId, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));
}
type PricedMsc = { sku: string | null; category: string | null; brand: string | null; name: string };
export const prCtx = (msc: PricedMsc) => ({ sku: msc.sku ?? "", category: msc.category ?? "", brand: msc.brand ?? "", name: msc.name ?? "" });

/** MSC'nin baz fiyatlandırması. `src` verilirse liste fiyatı/kur/iskonto o kaynaktan alınır (marj/KDV MSC'den). */
export function mscPricingOf(msc: MscRow, src?: Source | null) {
  const listPrice = src ? src.listPrice : (parseFloat(msc.listPrice ?? "") || 0);
  const fxRate = src ? src.fxRate : (parseFloat(msc.fxRate ?? "1") || 1);
  const discounts = src ? src.discounts : [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0);
  return computeMscPricing({
    listPrice, fxRate, discounts,
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
}

/** Bir kanala giden KDV-hariç fiyat: reprice override (varsa) veya baz fiyat + kurallar. */
export function channelExVatPrice(msc: MscRow, rules: PrRule[], channelId: string): number {
  return channelExVatPriceSrc(msc, rules, channelId, null);
}

/** SmartStore KDV-hariç fiyatı: kanal fiyatı + Ek Kargo Ücreti (Smart'ta ayrı gönderilmez, fiyata dahil edilir). */
export function smartExVatPrice(msc: MscRow, rules: PrRule[], channelId: string): number {
  return channelExVatPrice(msc, rules, channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
}

/** Siteye giden toplam stok = MSC/XML stoğu + yayına özel manuel stok. */
export const channelStock = (msc: MscRow, manualStock: number | null | undefined) => (msc.stock ?? 0) + (manualStock || 0);

/** "Güncellenecek Alanlar" süzgeci: var olan üründe yalnız seçili alanlar; yeni üründe/`null`da hepsi. */
export function fieldGate(updateFields: string[] | null | undefined, isUpdate: boolean) {
  const gate = isUpdate && Array.isArray(updateFields);
  return (k: string) => !gate || (updateFields as string[]).includes(k);
}

/** Aktif kaynağı çözer (kaynak yoksa null → MSC ham alanları kullanılır). */
export function activeSourceOf(msc: MscRow, sources: Source[]): Source | null {
  if (sources.length === 0) return null;
  return resolvePriceSource(sources, (msc.priceStrategy as PriceStrategy) ?? "primary");
}

/** Kaynak-farkında KDV-hariç kanal fiyatı: aktif kaynak + fiyat kuralları. */
export function channelExVatPriceSrc(msc: MscRow, rules: PrRule[], channelId: string, src: Source | null): number {
  const reprice = parseFloat(msc.repricePrice ?? "") || 0;
  const base = reprice > 0 ? reprice : mscPricingOf(msc, src).saleExVatTRY;
  return applyPricingRules(base, prCtx(msc), rules, channelId).finalExVat;
}

/** Kaynak-farkında siteye giden stok (+ manuel). Kaynak yoksa MSC.stock. */
export function channelStockSrc(msc: MscRow, sources: Source[], src: Source | null, manualStock: number | null | undefined): number {
  const base = sources.length === 0 ? (msc.stock ?? 0) : resolveStock(sources, (msc.stockStrategy as StockStrategy) ?? "price_source", src);
  return base + (manualStock || 0);
}

export interface SyncResult { ok: boolean; updated: number; failed: number; checked: number; error?: string }

/** Bir MSC'nin yayında olduğu tüm sitelerde FİYAT + STOK'u yeniden hesaplayıp gönderir (hızlı canlı senkron).
 *  - Yalnız "fiyat"/"stok" seçili alanlar gönderilir (updateFields null = ikisi de).
 *  - Ürün sitede yoksa (404) yayından otomatik düşürülür (reconcile).
 *  İçerik (ad/açıklama/görsel) bu yolla GİTMEZ; onlar modaldan "Güncelle & Yayınla" ile gider. */
export async function syncPublishedPricesFor(tid: string, mscId: string): Promise<SyncResult> {
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, updated: 0, failed: 0, checked: 0, error: "Ürün yok." };
  const sources = (await listMscSources(tid, mscId)).map(toSource);
  const activeSrc = activeSourceOf(msc, sources);
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => p.wooProductId);
  if (pubs.length === 0) return { ok: true, updated: 0, failed: 0, checked: 0 };
  const rules = toPrRules(await listActivePricingRules(tid));
  let updated = 0, failed = 0;
  for (const pub of pubs) {
    if (pub.status === "removed") continue; // XML'den kaldırılan ürünün stoğunu geri yazma
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) { failed++; continue; }
    // Sadece "fiyat"/"stok" seçili alanlar senkronda gönderilir (null = ikisi de).
    const uf = pub.updateFields;
    const wantPrice = !Array.isArray(uf) || uf.includes("price");
    const wantStock = !Array.isArray(uf) || uf.includes("stock");
    if (!wantPrice && !wantStock) continue;
    if (c.type === "smartstore") {
      // SmartStore: KDV dahil/hariç kanal ayarına göre fiyat; ek kargo fiyata dahil; hep pub'daki ürün/SKU güncellenir.
      const priceExOrInc = channelExVatPriceSrc(msc, rules, pub.channelId, activeSrc) + (parseFloat(msc.extraShipping ?? "") || 0);
      const vat = parseFloat(msc.vatRate ?? "") || 0;
      const price = c.pricesTaxInclusive ? priceExOrInc * (1 + vat / 100) : priceExOrInc;
      const id = pub.wooProductId ?? await smartFindBySku(c, pub.externalSku || msc.sku || "");
      if (!id) { failed++; continue; }
      const body: Record<string, unknown> = { Published: true };
      if (wantPrice) body.Price = Number(price.toFixed(2));
      if (wantStock) body.StockQuantity = channelStockSrc(msc, sources, activeSrc, pub.manualStock);
      try {
        const r = await smartRequest(c, `/Products(${id})`, { method: "PATCH", body: JSON.stringify(body) });
        if (r.ok || r.status === 204) updated++;
        else if (r.status === 404) await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
        else failed++;
      } catch { failed++; }
      continue;
    }
    // WooCommerce: her site için kendi (+ tüm-site) fiyat kurallarını uygula.
    const regular = channelExVatPriceSrc(msc, rules, pub.channelId, activeSrc);
    const body: Record<string, unknown> = {};
    if (wantPrice) {
      body.regular_price = regular.toFixed(2);
      const pct = parseFloat(pub.salePercent ?? "") || 0;
      body.sale_price = pub.saleEnabled && pct > 0 ? (regular * (1 - pct / 100)).toFixed(2) : "";
    }
    if (wantStock) { body.manage_stock = true; body.stock_quantity = channelStockSrc(msc, sources, activeSrc, pub.manualStock); }
    try {
      const r = await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify(body) });
      if (r.ok) updated++;
      else if (r.status === 404) await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
      else failed++;
    } catch { failed++; }
  }
  return { ok: true, updated, failed, checked: pubs.length };
}

/** Ürün XML'den kaldırıldı: sitelerde SİLMEDEN stoğu 0'a çeker ve yayını "removed" işaretler.
 *  Ürün sitede yoksa (404) yayından düşürür. Etkilenen site sayısını döndürür. */
export async function markRemovedOnSites(tid: string, mscId: string): Promise<{ count: number }> {
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => p.wooProductId && p.status !== "removed");
  let count = 0;
  for (const pub of pubs) {
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) continue;
    try {
      if (c.type === "smartstore") {
        const id = pub.wooProductId!;
        const r = await smartRequest(c, `/Products(${id})`, { method: "PATCH", body: JSON.stringify({ StockQuantity: 0, Published: true }) });
        if (r.status === 404) { await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null }); continue; }
      } else {
        const r = await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify({ manage_stock: true, stock_quantity: 0 }) });
        if (r.status === 404) { await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null }); continue; }
      }
      // Ürünü SİLMEDEN yalnız yayın durumunu "removed" yap (wooProductId korunur).
      await setPublicationResult(tid, pub.id, { status: "removed" });
      count++;
    } catch { /* atla — bir sonraki feed çalışmasında tekrar denenir */ }
  }
  return { count };
}

/** Bir tenant'ın verilen MSC id'lerinin tümünü senkronlar (toplu). */
export async function syncManyPublished(tid: string, mscIds: string[]): Promise<{ products: number; updated: number; failed: number }> {
  let updated = 0, failed = 0;
  for (const id of mscIds) {
    const r = await syncPublishedPricesFor(tid, id);
    updated += r.updated; failed += r.failed;
  }
  return { products: mscIds.length, updated, failed };
}
