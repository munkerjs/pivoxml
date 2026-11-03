"use server";
// Site detayı: WooCommerce'ten CANLI çekilen listelerin önbellekli okuma uçları + "Güncelle" (tümünü tazele).
// Önbellek tenant + kanal bazlı (Redis, lib/channels/siteCache). Canlı çekim mevcut eylemlerle yapılır (aynı
// sonuç biçimi, aynı yetki kontrolü). Kanal sahipliği HER çağrıda getChannelCredentials(tid, …) ile doğrulanır —
// başka kiracının kanalı için önbellek okunmaz/yazılmaz.
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { readSiteCacheMeta, siteCacheRead, type SiteCacheScope } from "@/lib/channels/siteCache";
import {
  DEFAULT_ORDERS_QUERY, DEFAULT_PRODUCTS_QUERY, SITE_RESOURCE_LABEL, gridVariant, isSiteCacheFresh, siteResourcesFor,
  type GridQueryLike, type SiteListResource, type SiteResource,
} from "@/lib/channels/siteCacheKeys";
import {
  fetchSiteOrdersPage, fetchSiteProductsPage, getStoreCurrency,
  type SiteOrderFilters, type SiteProductFilters, type WooOrder, type WooProduct,
} from "./actions";
import { listWooAttributes, listWooBrands, listWooCategories, type WooAttr, type WooBrand, type WooCat } from "./taxonomyActions";
import { listSitePages, type WpPageRow } from "./seoActions";
import { listWpCategories, listWpPosts, type WpPost, type WpTerm } from "./blogActions";

async function scopeFor(channelId: string): Promise<(SiteCacheScope & { type: string; purpose: string }) | null> {
  const tid = await currentTenantId();
  if (!tid || !channelId) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return null;
  return { tid, channelId, storeUrl: c.storeUrl, type: c.type, purpose: c.purpose };
}

export interface CacheStamp { fetchedAt?: number; cached?: boolean }
export type SiteListItem<R extends SiteListResource> =
  R extends "categories" ? WooCat : R extends "brands" ? WooBrand : R extends "attributes" ? WooAttr
  : R extends "pages" ? WpPageRow : R extends "posts" ? WpPost : WpTerm;

const LIST_LOADERS: Record<SiteListResource, (channelId: string) => Promise<{ ok: boolean; items?: unknown[]; error?: string }>> = {
  categories: listWooCategories,
  brands: listWooBrands,
  attributes: listWooAttributes,
  pages: listSitePages,
  posts: listWpPosts,
  postCategories: listWpCategories,
};

/** Liste kaynağı (kategoriler/markalar/nitelikler/sayfalar/yazılar/yazı kategorileri) — önbellekten, yoksa canlı. */
export async function getCachedSiteList<R extends SiteListResource>(
  channelId: string, resource: R, fresh = false,
): Promise<{ ok: boolean; items?: SiteListItem<R>[]; error?: string } & CacheStamp> {
  const s = await scopeFor(channelId);
  if (!s) return { ok: false, error: "Site bulunamadı." };
  const loader = LIST_LOADERS[resource];
  if (!loader) return { ok: false, error: "Bilinmeyen kaynak." };
  const r = await siteCacheRead<SiteListItem<R>[]>(s, resource, "all", async () => {
    const x = await loader(channelId);
    return x.ok ? { ok: true, value: (x.items ?? []) as SiteListItem<R>[], count: x.items?.length ?? 0 } : { ok: false, error: x.error };
  }, { fresh });
  return r.ok ? { ok: true, items: r.value, fetchedAt: r.fetchedAt, cached: r.cached } : { ok: false, error: r.error };
}

/** Mağaza para birimi (Ürünler sekmesi fiyat sütunu). */
export async function getCachedStoreCurrency(channelId: string, fresh = false): Promise<{ code: string; symbol: string }> {
  const s = await scopeFor(channelId);
  if (!s || s.type !== "woocommerce") return { code: "", symbol: "" };
  const r = await siteCacheRead(s, "currency", "all", async () => {
    const cur = await getStoreCurrency(channelId);
    // Boş = okunamadı → önbelleğe alma (sonraki açılış yeniden dener).
    return cur.code || cur.symbol ? { ok: true, value: cur } : { ok: false, error: "Para birimi okunamadı." };
  }, { fresh });
  return r.ok ? r.value : { code: "", symbol: "" };
}

/** Ürünler grid'i: sayfa/arama/sıralama/filtre varyantı başına önbellek. */
export async function fetchCachedProductsPage(
  channelId: string, q: GridQueryLike, filters?: SiteProductFilters, fresh = false,
): Promise<{ ok: boolean; rows?: WooProduct[]; total?: number; error?: string } & CacheStamp> {
  const s = await scopeFor(channelId);
  if (!s) return { ok: false, error: "Site bulunamadı." };
  const r = await siteCacheRead<{ rows: WooProduct[]; total: number }>(s, "products", gridVariant(q, filters), async () => {
    const x = await fetchSiteProductsPage(channelId, q, filters);
    return x.ok ? { ok: true, value: { rows: x.rows ?? [], total: x.total ?? 0 }, count: x.total ?? 0 } : { ok: false, error: x.error };
  }, { fresh });
  return r.ok ? { ok: true, rows: r.value.rows, total: r.value.total, fetchedAt: r.fetchedAt, cached: r.cached } : { ok: false, error: r.error };
}

/** Siparişler grid'i: sayfa/arama/sıralama/filtre varyantı başına önbellek. */
export async function fetchCachedOrdersPage(
  channelId: string, q: GridQueryLike, filters: SiteOrderFilters, fresh = false,
): Promise<{ ok: boolean; rows?: WooOrder[]; total?: number; readOnly?: boolean; error?: string } & CacheStamp> {
  const s = await scopeFor(channelId);
  if (!s) return { ok: false, error: "Site bulunamadı." };
  const r = await siteCacheRead<{ rows: WooOrder[]; total: number; readOnly?: boolean }>(s, "orders", gridVariant(q, filters), async () => {
    const x = await fetchSiteOrdersPage(channelId, q, filters);
    return x.ok ? { ok: true, value: { rows: x.rows ?? [], total: x.total ?? 0, readOnly: x.readOnly }, count: x.total ?? 0 } : { ok: false, error: x.error };
  }, { fresh });
  return r.ok ? { ok: true, rows: r.value.rows, total: r.value.total, readOnly: r.value.readOnly, fetchedAt: r.fetchedAt, cached: r.cached } : { ok: false, error: r.error };
}

export interface SiteResourceStatus { key: SiteResource; label: string; at: number | null; count: number | null; fresh: boolean; error: string | null; errorAt: number | null }

/** Kanalın önbellek durumu: kaynak başına son başarılı çekim, kayıt sayısı, son hata. */
export async function getSiteCacheStatus(channelId: string): Promise<{ ok: boolean; resources: SiteResourceStatus[] }> {
  const s = await scopeFor(channelId);
  if (!s) return { ok: false, resources: [] };
  const meta = await readSiteCacheMeta(s.tid, s.channelId);
  const now = Date.now();
  return {
    ok: true,
    resources: siteResourcesFor(s).map((key) => {
      const m = meta[key] ?? {};
      const errNewer = !!m.err && (!m.at || (m.errAt ?? 0) > m.at);
      return { key, label: SITE_RESOURCE_LABEL[key], at: m.at ?? null, count: m.count ?? null, fresh: isSiteCacheFresh(key, m.at, now), error: errNewer ? m.err ?? null : null, errorAt: errNewer ? m.errAt ?? null : null };
    }),
  };
}

/** "Güncelle": TEK kaynağı siteden canlı çekip önbelleği tazeler (istemci kaynakları sırayla çağırır → ilerleme).
 *  Hata olursa eski önbellek korunur, hata metni döner. fresh=false: açılışta eksikleri doldurma (önbellekte varsa
 *  siteye gidilmez). Ürün/sipariş için grid'in AÇILIŞ görünümü ısıtılır (DEFAULT_*_QUERY). */
export async function refreshSiteResource(channelId: string, resource: SiteResource, fresh = true): Promise<{ ok: boolean; count?: number; error?: string; ms: number }> {
  const t0 = Date.now();
  const done = (x: { ok: boolean; count?: number; error?: string }) => ({ ...x, ms: Date.now() - t0 });
  switch (resource) {
    case "products": { const r = await fetchCachedProductsPage(channelId, DEFAULT_PRODUCTS_QUERY, {}, fresh); return done({ ok: r.ok, count: r.total, error: r.error }); }
    case "orders": { const r = await fetchCachedOrdersPage(channelId, DEFAULT_ORDERS_QUERY, {}, fresh); return done({ ok: r.ok, count: r.total, error: r.error }); }
    case "currency": { const r = await getCachedStoreCurrency(channelId, fresh); return done(r.code || r.symbol ? { ok: true } : { ok: false, error: "Para birimi okunamadı." }); }
    default: { const r = await getCachedSiteList(channelId, resource, fresh); return done({ ok: r.ok, count: r.items?.length, error: r.error }); }
  }
}
