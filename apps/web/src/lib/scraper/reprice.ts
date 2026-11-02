import { scaleToOurPack } from "./pack";

const scaleToOurPackPrice = (price: number, pack: number, ourPack: number, ourPrice: number) => scaleToOurPack(price, pack, ourPack, ourPrice > 0 ? ourPrice : null).price;

export type RepriceEffectType = "percent_below" | "fixed_below" | "percent_above" | "fixed_above" | "close_on_removal";

export interface RepriceInput {
  competitorEffective: number;
  netCostTRY: number;
  currentSalePrice: number;
  effectType: RepriceEffectType;
  effectValue: number;
  minMarginPct: number;
}

/** Rakip fiyatına göre yeni satış fiyatı; marj tabanı korunur. Gerek yoksa null.
 *  below → rakibin altına in (yalnız indirim). above → rakibin üstüne çık. close_on_removal → fiyat etkisi yok (null). */
export function computeReprice(i: RepriceInput): number | null {
  if (i.effectType === "close_on_removal") return null;
  if (!(i.competitorEffective > 0)) return null;
  const isAbove = i.effectType === "percent_above" || i.effectType === "fixed_above";
  const isPercent = i.effectType === "percent_below" || i.effectType === "percent_above";
  const delta = isPercent ? i.competitorEffective * ((i.effectValue || 0) / 100) : (i.effectValue || 0);
  const target = isAbove ? i.competitorEffective + delta : i.competitorEffective - delta;
  // "Altına in" yalnız indirim yapar (rakip zaten ucuzsa / hedef mevcut fiyattan yüksekse dokunma).
  if (!isAbove && target >= i.currentSalePrice) return null;
  const floor = i.netCostTRY * (1 + (i.minMarginPct || 0) / 100);
  const next = Math.max(target, floor);
  // Geçersiz (0/negatif) fiyat yazma: netCost yoksa floor=0 + hedef negatif → 0 dönerdi; kanal katmanı
  // "reprice>0" şartıyla 0'ı yok sayıp baz fiyatı gönderir, ama DB'de yetim 0-override + sahte "0'a
  // repriced" logu kalırdı (L4). Böyle durumda hiç dokunma.
  if (!(next > 0)) return null;
  // "Altına in" HİÇBİR koşulda mevcut fiyatı YÜKSELTMEZ: marj tabanı (floor) mevcut satıştan
  // yüksekse indirim yapılamaz demektir → dokunma (kullanıcının fiyatını artırma).
  if (!isAbove && next >= i.currentSalePrice) return null;
  return next;
}

/** Rakip teklifi: KDV-HARİÇ'e normalize edilmiş fiyat + rakibin paket adedi. */
export interface RepriceOffer { exVat: number; pack: number; label?: string }
export interface RepriceDecisionInput {
  offers: RepriceOffer[];
  ourPack: number;
  /** Kartın yayında olduğu her sitedeki KDV-hariç ürün fiyatı (baz + o sitenin fiyat kuralları; otomatik fiyat HARİÇ).
   *  Hiçbir sitede değilse çağıran baz fiyatı (+ tüm-site kuralları) tek eleman olarak verir. */
  sitePrices: number[];
  /** Ek kargo: sitede ürün fiyatına eklenir (müşterinin gördüğü fiyat = ürün + ek kargo). */
  extraShipping: number;
  netCostTRY: number;
  rule: { effectType: RepriceEffectType; effectValue: number; minMarginPct: number };
}
export interface RepriceDecision {
  /** Karta yazılacak KDV-hariç otomatik fiyat (ek kargo HARİÇ) ya da null (dokunma / normale dön). */
  price: number | null;
  mode: "ceiling" | "exact" | null;
  /** Kıyas yapılan en ucuz rakip (bizim paket ölçeğinde, KDV hariç, sitede görünen fiyat düzleminde) ve bizim en yüksek site fiyatımız. */
  competitor: number | null;
  current: number;
  /** Mantıksız düşük okunduğu için (ör. indirim yüzdesi fiyat sanıldı) yok sayılan teklif sayısı. */
  ignored: number;
}

/** Bir kartın otomatik fiyat kararı (saf). Kıyas MÜŞTERİNİN GÖRDÜĞÜ fiyatla yapılır: en pahalı sitemiz (baz + kurallar + ek kargo)
 *  rakibin hedefinin üstündeyse fiyat iner. "Altına in" kararı TAVAN (ceiling) olarak yazılır: zaten ucuz olan sitede fiyat
 *  yükselmez (bkz. publishCore.channelExVatPrice). Rakip fiyatı bizim fiyatın %25'inden azsa okuma hatası sayılır (ör. "%10"
 *  rozetini fiyat sanan seçici) — o teklifle fiyat kırılmaz. */
export function decideReprice(i: RepriceDecisionInput): RepriceDecision {
  const ship = i.extraShipping > 0 ? i.extraShipping : 0;
  const current = (i.sitePrices.length ? Math.max(...i.sitePrices) : 0) + ship;
  let ignored = 0;
  const comps: number[] = [];
  for (const o of i.offers) {
    if (!(o.exVat > 0)) continue;
    const p = scaleToOurPackPrice(o.exVat, o.pack, i.ourPack, current);
    if (current > 0 && p < current * 0.25) { ignored++; continue; }
    comps.push(p);
  }
  if (!comps.length || i.rule.effectType === "close_on_removal") return { price: null, mode: null, competitor: comps.length ? Math.min(...comps) : null, current, ignored };
  const competitor = Math.min(...comps);
  const m = i.rule.minMarginPct || 0;
  // Marj tabanı ürün fiyatı içindir; ek kargo üstüne aynen eklenir → net maliyete ship/(1+m) ekleyerek taban = maliyet×(1+m) + ek kargo.
  const site = computeReprice({
    competitorEffective: competitor, netCostTRY: i.netCostTRY + ship / (1 + m / 100), currentSalePrice: current,
    effectType: i.rule.effectType, effectValue: i.rule.effectValue, minMarginPct: m,
  });
  const isAbove = i.rule.effectType === "percent_above" || i.rule.effectType === "fixed_above";
  const price = site != null && site - ship > 0 ? Number((site - ship).toFixed(4)) : null;
  return { price, mode: price == null ? null : isAbove ? "exact" : "ceiling", competitor, current, ignored };
}
