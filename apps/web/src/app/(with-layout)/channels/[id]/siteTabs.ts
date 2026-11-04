// Site detayı sol menüsünün SAF tanımı: hangi kanal türünde hangi bölümler var, gruplar ve ?tab= çözümü.
// URL sözleşmesi: ?tab=<anahtar> — anahtarlar ESKİ yatay sekmelerle birebir aynı (products, orders, sync, categories,
// brands, attributes, pages, blog, reconcile, orphans, design, apiload, feeds, settings, permissions; + push); panelin
// başka yerlerindeki derin bağlantılar (ör. ?tab=settings, ?tab=blog, ?tab=orphans) bu yüzden çalışmaya devam eder.

export type SiteTabKey =
  | "products" | "orders" | "sync" | "categories" | "brands" | "attributes" | "pages" | "blog"
  | "reconcile" | "orphans" | "design" | "apiload" | "feeds" | "settings" | "permissions" | "push";

export interface SiteTabDef { key: SiteTabKey; label: string; description: string }
export interface SiteTabGroupDef { label: string; items: SiteTabDef[] }

const T: Record<SiteTabKey, SiteTabDef> = {
  products: { key: "products", label: "Ürünler", description: "Sitedeki ürünler; bizden yayınlananlar ürün kartına, diğerleri WooCommerce düzenleme penceresine açılır." },
  orders: { key: "orders", label: "Siparişler", description: "Sitenin siparişleri; toplu durum değiştirme ve sipariş detayı." },
  push: { key: "push", label: "Bildirimler", description: "Tarayıcı bildirimi aboneleri (gezdiği ürünler, sepeti), gruba / seçili abonelere bildirim ve otomatik sepet hatırlatma (Pivomart)." },
  sync: { key: "sync", label: "Güncelleme Sırası", description: "Senkron bekleyen ürünler, toplu yeniden gönderim ilerlemesi ve senkron geçmişi." },
  categories: { key: "categories", label: "Kategoriler", description: "Sitedeki ürün kategorileri; açıklama ve SEO meta AI ile doldurulabilir." },
  brands: { key: "brands", label: "Markalar", description: "Sitedeki ürün markaları; açıklama ve SEO meta AI ile doldurulabilir." },
  attributes: { key: "attributes", label: "Nitelikler", description: "Ürün nitelikleri (renk, beden…) ve terimleri." },
  pages: { key: "pages", label: "Sayfalar", description: "Sitenin sayfaları ve SEO meta ayarları." },
  blog: { key: "blog", label: "Yazılar", description: "Blog yazıları: AI ile içerik üretimi, düzenleme ve silme." },
  reconcile: { key: "reconcile", label: "Devralma", description: "Sitede zaten bulunan ürünleri havuzla eşleştirip PivoXML yönetimine alma." },
  orphans: { key: "orphans", label: "Bağlantısız Ürünler", description: "Sitede olup PivoXML kartına bağlı olmayan ürünler: bağla ya da doğrulayarak sil." },
  design: { key: "design", label: "Tasarım", description: "Eklenti/tema sürümleri, tema ayarları ve mağaza bileşenleri." },
  apiload: { key: "apiload", label: "REST API", description: "Bu siteye yapılan canlı REST API çağrıları ve yük." },
  feeds: { key: "feeds", label: "XML Feedleri", description: "Sitenin ürün aynası ve platform XML feed'leri." },
  settings: { key: "settings", label: "Ayarlar", description: "Bağlantı, logo, senkron performansı, PivoSEO ve eklenti modülleri." },
  permissions: { key: "permissions", label: "İzinler", description: "Sipariş çekme, SEO eklentisi ve IndexNow." },
};

/** Affiliate sitenin görebildiği bölümler (e-ticaret sekmeleri yok). */
export const AFFILIATE_TABS: SiteTabKey[] = ["categories", "pages", "blog", "design", "apiload", "settings", "permissions"];

/** Kanal türüne göre gruplu sol menü. */
export function siteTabGroups(ch: { type: string; purpose?: string | null }): SiteTabGroupDef[] {
  const g = (label: string, keys: SiteTabKey[]): SiteTabGroupDef => ({ label, items: keys.map((k) => T[k]) });
  if (ch.purpose === "affiliate") {
    return [g("Katalog", ["categories"]), g("İçerik", ["pages", "blog"]), g("Site", ["design", "apiload", "settings", "permissions"])];
  }
  if (ch.type !== "woocommerce") {
    // SmartStore: yalnız ürün/sipariş/senkron + ayarlar.
    return [g("Katalog", ["products"]), g("Satış", ["orders"]), g("Senkron", ["sync"]), g("Site", ["settings", "permissions"])];
  }
  return [
    g("Katalog", ["products", "categories", "brands", "attributes"]),
    g("Satış", ["orders", "push"]),
    g("Senkron", ["sync", "reconcile", "orphans", "feeds"]),
    g("İçerik", ["pages", "blog"]),
    g("Site", ["design", "apiload", "settings", "permissions"]),
  ];
}

export function siteTabKeys(ch: { type: string; purpose?: string | null }): SiteTabKey[] {
  return siteTabGroups(ch).flatMap((g) => g.items.map((i) => i.key));
}

/** ?tab= değerini çöz: kanalda olmayan/bilinmeyen değer → varsayılan (affiliate: Tasarım, diğerleri: Ürünler). */
export function resolveSiteTab(q: string | null | undefined, ch: { type: string; purpose?: string | null }): SiteTabKey {
  const keys = siteTabKeys(ch);
  if (q && (keys as string[]).includes(q)) return q as SiteTabKey;
  return ch.purpose === "affiliate" ? "design" : "products";
}

export function siteTabDef(key: SiteTabKey): SiteTabDef { return T[key]; }
