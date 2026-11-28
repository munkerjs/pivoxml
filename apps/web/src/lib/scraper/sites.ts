// Rakip Fiyat Takibi — site bazlı SAF yardımcılar (0203). Worker + sunucu + istemci import edebilir (ağ/DB yok).
// Rakip linki bir ya da birkaç mağaza sitesine bağlıdır (channel_ids; boş = tüm siteler). Otomatik fiyat site başına
// kartın reprice_by_channel alanına yazılır; NULL ise eski tek reprice_price tüm sitelerde geçerlidir (geçiş dönemi).

export type RepriceMode = "ceiling" | "exact";
export type RepriceMap = Record<string, { price: number; mode: RepriceMode }>;

/** Link bu siteyle kıyaslanır mı? Boş liste = tüm siteler. */
export function linkAppliesToSite(channelIds: readonly string[] | null | undefined, channelId: string): boolean {
  return !channelIds || channelIds.length === 0 || channelIds.includes(channelId);
}

interface RepriceCarrier { repricePrice?: string | null; repriceMode?: string | null; repriceByChannel?: RepriceMap | null }

/** Bu siteye uygulanan otomatik fiyat (KDV hariç, ek kargo hariç) ya da null. */
export function repriceForChannel(msc: RepriceCarrier, channelId: string | null): { price: number; mode: RepriceMode } | null {
  const by = msc.repriceByChannel;
  if (by && typeof by === "object") {
    const e = channelId ? by[channelId] : undefined;
    return e && Number(e.price) > 0 ? { price: Number(e.price), mode: e.mode === "ceiling" ? "ceiling" : "exact" } : null;
  }
  const p = parseFloat(msc.repricePrice ?? "") || 0;
  return p > 0 ? { price: p, mode: msc.repriceMode === "ceiling" ? "ceiling" : "exact" } : null;
}

/** Site bazlı otomatik fiyat sonrası sitenin KDV-hariç ürün fiyatı (ek kargo hariç). ruled = baz + o sitenin fiyat kuralları. */
export function applySiteReprice(msc: RepriceCarrier, channelId: string | null, ruled: number): number {
  const r = repriceForChannel(msc, channelId);
  if (!r) return ruled;
  return r.mode === "ceiling" ? Math.min(r.price, ruled) : r.price;
}

/** Site kararlarından karta yazılacak değerler: harita (fiyatı olan siteler) + özet (en yüksek site fiyatı; ekranlar/kilitler için).
 *  Hiçbir sitede fiyat yoksa ikisi de null (normal fiyata dönüş). */
export function buildRepriceMap(decisions: { channelId: string; price: number | null; mode: RepriceMode | null }[]): { map: RepriceMap | null; summary: number | null; mode: RepriceMode | null } {
  const map: RepriceMap = {};
  for (const d of decisions) if (d.channelId && d.price != null && d.price > 0) map[d.channelId] = { price: Number(d.price.toFixed(4)), mode: d.mode ?? "exact" };
  const vals = Object.values(map);
  if (!vals.length) return { map: null, summary: null, mode: null };
  const top = vals.reduce((a, b) => (b.price > a.price ? b : a));
  return { map, summary: top.price, mode: top.mode };
}

/** İki harita aynı mı (0,005 ₺ tolerans)? Eski tek fiyatlı kart (map null + reprice_price dolu) haritalı karara göre HEP farklıdır. */
export function sameRepriceMap(a: RepriceMap | null | undefined, b: RepriceMap | null | undefined): boolean {
  const ka = a ? Object.keys(a) : [], kb = b ? Object.keys(b) : [];
  if (ka.length !== kb.length) return false;
  return ka.every((k) => !!b?.[k] && Math.abs(a![k].price - b[k].price) < 0.005 && a![k].mode === b[k].mode);
}
