// Site detayı canlı veri önbelleği — SAF yardımcılar (Redis/Node bağımlılığı YOK; istemci de import eder).
//
// Tasarım: her kaynak (ürünler, siparişler, kategoriler…) tenant + kanal + kaynak + "nesil" + sorgu varyantı
// anahtarıyla Redis'te durur. Geçersiz kılma = o SİTENİN o kaynağının nesil sayacını artırmak (INCR): eski
// nesildeki tüm varyantlar (ör. ürünlerin her sayfası/araması) tek hamlede okunmaz olur, TTL ile kendiliğinden
// silinir. Nesil SİTE adresiyle (siteKeyOf(storeUrl)) anahtarlanır, çünkü siteye yazan her yol (panel, worker,
// toplu yayın) kanal kimliğini değil yalnız storeUrl'ü bilir (lib/woo/client.ts tracedFetch).

export type SiteResource =
  | "products" | "orders" | "categories" | "brands" | "attributes"
  | "pages" | "posts" | "postCategories" | "currency";

/** Tümü liste olarak saklanan (varyantsız) kaynaklar. */
export type SiteListResource = "categories" | "brands" | "attributes" | "pages" | "posts" | "postCategories";

export const SITE_RESOURCE_LABEL: Record<SiteResource, string> = {
  products: "Ürünler",
  orders: "Siparişler",
  categories: "Kategoriler",
  brands: "Markalar",
  attributes: "Nitelikler",
  pages: "Sayfalar",
  posts: "Yazılar",
  postCategories: "Yazı kategorileri",
  currency: "Para birimi",
};

const MIN = 60_000;
/** Kaynak başına yaşam süresi. Ürün/sipariş sitede (müşteri, senkron) sık değişir → kısa; taksonomi/sayfa/yazı
 *  çoğunlukla panelden değişir (yazma anında geçersiz kılınır) → uzun. "Güncelle" her zaman canlı çeker. */
export const SITE_RESOURCE_TTL_MS: Record<SiteResource, number> = {
  products: 30 * MIN,
  orders: 10 * MIN,
  categories: 12 * 60 * MIN,
  brands: 12 * 60 * MIN,
  attributes: 12 * 60 * MIN,
  pages: 12 * 60 * MIN,
  posts: 12 * 60 * MIN,
  postCategories: 12 * 60 * MIN,
  currency: 24 * 60 * MIN,
};

/** Nesil sayacının ömrü: veri TTL'lerinin çok üstünde (sayaç düşerse eski nesil verisi çoktan silinmiş olur). */
export const SITE_CACHE_GEN_TTL_MS = 30 * 24 * 60 * MIN;
/** Durum (meta) kaydının ömrü. */
export const SITE_CACHE_META_TTL_MS = 2 * 24 * 60 * MIN;

/** Kanal türüne göre site detayında önbelleklenen kaynaklar ("Güncelle" düğmesinin çektiği liste, sırayla). */
export function siteResourcesFor(ch: { type: string; purpose?: string | null }): SiteResource[] {
  if (ch.type === "smartstore") return ["products", "orders"];
  if (ch.purpose === "affiliate") return ["categories", "pages", "posts", "postCategories"];
  return ["products", "orders", "categories", "brands", "attributes", "pages", "posts", "postCategories", "currency"];
}

// ————————————————————————————————— Anahtarlar —————————————————————————————————
const V = "v1";
export const siteCacheGenKey = (siteKey: string, r: SiteResource) => `site-cache-gen:${V}:${siteKey}:${r}`;
export const siteCacheDataKey = (tid: string, channelId: string, r: SiteResource, gen: number, variantHash: string) =>
  `site-cache:${V}:${tid}:${channelId}:${r}:g${gen}:${variantHash}`;
export const siteCacheMetaKey = (tid: string, channelId: string) => `site-cache-meta:${V}:${tid}:${channelId}`;

/** Anahtar sırasından bağımsız, kararlı JSON (aynı sorgu = aynı varyant). undefined/boş dize alanlar atılır. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== "").sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}

/** FNV-1a 32 bit → 8 haneli hex (anahtar kısaltma; çakışmaya karşı varyant metni değerin içinde de saklanır). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export interface GridQueryLike { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }

/** Sayfalı grid sorgusunu (+ filtreler) normalize edip varyant metnine çevirir. Boş filtreler yok sayılır. */
export function gridVariant(q: GridQueryLike, filters?: object): string {
  const f: Record<string, string> = {};
  for (const [k, v] of Object.entries((filters ?? {}) as Record<string, unknown>)) {
    const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v);
    if (s) f[k] = s;
  }
  return stableStringify({
    p: Math.max(0, Math.floor(q.pageIndex || 0)),
    s: Math.max(1, Math.floor(q.pageSize || 10)),
    q: (q.search ?? "").trim(),
    o: q.sort ? `${q.sort.id}:${q.sort.desc ? "d" : "a"}` : "",
    f,
  });
}

/** "Güncelle" düğmesinin ısıttığı VARSAYILAN görünüm — DataGrid'in açılış sorgusuyla birebir aynı olmalı
 *  (ilk sayfa, 10 satır, aramasız; siparişler tarihe göre yeni→eski). */
export const DEFAULT_PRODUCTS_QUERY: GridQueryLike = { pageIndex: 0, pageSize: 10 };
export const DEFAULT_ORDERS_QUERY: GridQueryLike = { pageIndex: 0, pageSize: 10, sort: { id: "date", desc: true } };

// ————————————————————————————————— Yazma → geçersiz kılma eşlemesi —————————————————————————————————

/** Siteye yapılan bir YAZMA isteği (POST/PUT/PATCH/DELETE) hangi önbellek kaynaklarını bayatlatır?
 *  root = REST kökü (wc = wc/v3, wp = wp/v2, vst = velocity/v1), path = kök sonrası yol (sorgu dahil olabilir).
 *  Okumalar (GET/HEAD) hiçbir şeyi geçersiz kılmaz. Bilinmeyen yazmalar boş döner (gereksiz temizlik yok). */
export function resourcesForWrite(root: "wc" | "wp" | "vst", path: string, method: string): SiteResource[] {
  const m = (method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return [];
  const segs = (path.split("?")[0] || "").split("/").filter(Boolean);
  const [a, b] = segs;
  if (root === "wc") {
    if (a === "products") {
      if (b === "categories") return ["categories"];
      if (b === "brands") return ["brands"];
      if (b === "attributes") return ["attributes"];
      if (b === "tags" || b === "reviews" || b === "shipping_classes") return [];
      return ["products"]; // /products, /products/<id>, /products/batch, /products/<id>/variations…
    }
    if (a === "orders") return ["orders"];
    return [];
  }
  if (root === "wp") {
    if (a === "pages") return ["pages"];
    if (a === "posts") return ["posts"];
    if (a === "categories") return ["postCategories"];
    return [];
  }
  // velocity/v1 (eklenti): sayfa/yazı üreten uçlar.
  if (a === "pivomart" && (b === "migrate-pages" || b === "pages" || b === "restore" || b === "apply")) return ["pages"];
  if (a === "growth") return ["posts", "pages"];
  return [];
}

// ————————————————————————————————— Tazelik —————————————————————————————————

/** Kayıt hâlâ geçerli mi (TTL dolmadı mı)? */
export function isSiteCacheFresh(r: SiteResource, at: number | null | undefined, now = Date.now()): boolean {
  return !!at && now - at < SITE_RESOURCE_TTL_MS[r];
}

/** "az önce", "5 dk önce", "3 sa önce", "2 gün önce". */
export function relTimeTr(at: number | null | undefined, now = Date.now()): string {
  if (!at) return "hiç";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "az önce";
  const m = Math.round(s / 60);
  if (m < 60) return `${Math.max(1, m)} dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.floor(h / 24)} gün önce`;
}
