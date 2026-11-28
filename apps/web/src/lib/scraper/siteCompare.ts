// Fiyat Karşılaştırma — ürünün HER sitesini o siteye bağlı rakiplerle kıyaslar ve ürün satırının özetini seçer (SAF; istemci de import eder).
// Kural (kullanıcı kararı 2026-11-28): ürün EN AZ BİR sitemizde en ucuz/eşitse satır "ucuz" sayılır; satırda en avantajlı site gösterilir,
// tüm siteler Ayrıntı panelinde döküm olarak görünür.
import { scaleToOurPack } from "./pack";
import { linkAppliesToSite } from "./sites";

export type CompStatus = "expensive" | "cheaper" | "equal" | "nodata";

export interface SiteIn { channelId: string; name: string; /** KDV dahil, sitede geçen fiyat (otomatik fiyat dahil). */ price: number; /** Otomatik fiyat olmasaydı. */ base: number }
export interface OfferIn { linkId: string; channelIds: readonly string[]; /** KDV dahil rakip fiyatı (paket çevrilmemiş). */ price: number | null; pack: number }

export interface SiteComp {
  channelId: string; name: string; price: number; base: number; published: boolean; repriced: boolean;
  /** Bu siteyle kıyaslanan rakip sayısı, en ucuzu (bizim paket ölçeğinde), fark (+ = pahalıyız), sıramız (1 = en ucuz). */
  competitors: number; bestLinkId: string | null; bestPrice: number | null; diff: number | null; diffPct: number | null; status: CompStatus; rank: number | null;
}

export function compareSite(site: SiteIn, offers: OfferIn[], ourPack: number): SiteComp {
  const own = offers.filter((o) => !site.channelId || linkAppliesToSite(o.channelIds, site.channelId));
  const priced = own
    .filter((o) => o.price != null && o.price > 0)
    .map((o) => ({ linkId: o.linkId, p: scaleToOurPack(o.price!, o.pack, ourPack, site.price).price }))
    .sort((a, b) => a.p - b.p);
  const best = priced[0] ?? null;
  const diff = best ? site.price - best.p : null;
  const status: CompStatus = diff == null ? "nodata" : Math.abs(diff) < 0.01 ? "equal" : diff > 0 ? "expensive" : "cheaper";
  return {
    channelId: site.channelId, name: site.name, price: site.price, base: site.base, published: !!site.channelId,
    repriced: Math.abs(site.price - site.base) > 0.004,
    competitors: own.length, bestLinkId: best?.linkId ?? null, bestPrice: best?.p ?? null, diff, diffPct: best && best.p > 0 ? (diff! / best.p) * 100 : null, status,
    rank: best ? 1 + priced.filter((o) => o.p < site.price - 0.005).length : null,
  };
}

/** Tüm siteler + satırda gösterilecek site: kıyası olan siteler içinde farkı (%) EN DÜŞÜK olan (en az bir sitede ucuzsak o site). */
export function compareSites(sites: SiteIn[], offers: OfferIn[], ourPack: number): { perSite: SiteComp[]; pick: SiteComp | null } {
  const perSite = sites.map((s) => compareSite(s, offers, ourPack));
  const withData = perSite.filter((x) => x.diffPct != null);
  const pick = withData.length
    ? withData.reduce((a, b) => (b.diffPct! < a.diffPct! ? b : a))
    : perSite.find((x) => x.competitors > 0) ?? perSite[0] ?? null;
  return { perSite, pick };
}

/** "2 sitenin 1'inde en ucuzsunuz" gibi kısa özet (yalnız birden çok sitede kıyas varsa). */
export function siteSummary(perSite: SiteComp[]): string | null {
  const c = perSite.filter((x) => x.status !== "nodata");
  if (c.length < 2) return null;
  const ok = c.filter((x) => x.status === "cheaper" || x.status === "equal").length;
  return ok === c.length ? `${c.length} sitenin hepsinde en ucuz` : ok === 0 ? `${c.length} sitenin hepsinde pahalı` : `${c.length} sitenin ${ok}'inde en ucuz`;
}
