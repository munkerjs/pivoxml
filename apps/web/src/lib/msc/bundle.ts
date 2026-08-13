// Adet-paketi teklifi — paylaşılan tip + kâr-maksimum kademe önerici (pure, DB/istemci güvenli).
// Eklentinin _vst_bundle şekliyle birebir: { enabled, heading, tiers:[{qty,price,compare,badge,gift}] }.

export interface BundleTier {
  qty: number;      // adet
  price: number;    // paket TOPLAM fiyatı (KDV dahil, ₺)
  compare: number;  // eski/üstü çizili fiyat (KDV dahil) — 0 = gösterme
  badge: string;    // rozet (En Popüler / En İyi Fiyat…)
  gift: number;     // hediye WooCommerce ürün ID'si — 0 = yok
}

export interface BundleConfig {
  enabled: boolean;
  heading: string;
  tiers: BundleTier[];
}

export const EMPTY_BUNDLE: BundleConfig = { enabled: false, heading: "", tiers: [] };

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface SuggestInput {
  unitSaleInc: number;      // 1 adet KDV dahil satış fiyatı (₺)
  unitSaleEx: number;       // 1 adet KDV hariç satış fiyatı (₺)
  unitCost: number;         // 1 adet net maliyet (KDV hariç, ₺)
  orderIncrement?: number;  // min satış paketi (varsayılan 1)
  levels?: number;          // kademe sayısı (varsayılan 3)
  discounts?: number[];     // her kademe için toplam iskonto % (varsayılan [0, 8, 15])
  badges?: string[];        // varsayılan ["", "En Popüler", "En İyi Fiyat"]
  minMarginPct?: number;    // her kademede korunacak asgari kâr marjı % (maliyet üstü, varsayılan 5)
}

export interface SuggestedTier extends BundleTier {
  totalProfit: number;  // bu kademede toplam net kâr (₺)
  discountPct: number;  // uygulanan gerçek iskonto %
}

/**
 * Kâr-maksimum kademe önerisi: hacimle artan iskonto verir ama her kademe daima
 * maliyet + asgari marj üstünde kalır (iskonto gerekirse otomatik kısılır). Küçük iskontolar
 * → yüksek birim kâr; kullanıcı önerileri düzenleyebilir. Fiyatlar KDV dahil (vitrin gösterimi).
 */
export function suggestBundleTiers(i: SuggestInput): SuggestedTier[] {
  const inc = i.orderIncrement && i.orderIncrement > 1 ? i.orderIncrement : 1;
  const levels = Math.max(1, i.levels ?? 3);
  const discounts = i.discounts ?? [0, 8, 15];
  const badges = i.badges ?? ["", "En Popüler", "En İyi Fiyat"];
  const minMargin = (i.minMarginPct ?? 5) / 100;
  // KDV çarpanı (inc/ex); ex 0 ise 1 (KDV yok say).
  const vatMult = i.unitSaleEx > 0 ? i.unitSaleInc / i.unitSaleEx : 1;

  const out: SuggestedTier[] = [];
  for (let n = 0; n < levels; n++) {
    const qty = inc * (n + 1);
    const compareInc = round2(i.unitSaleInc * qty); // "tek tek al" toplamı = perakende × adet
    let disc = discounts[n] ?? discounts[discounts.length - 1] ?? 0;
    let priceInc = round2(compareInc * (1 - disc / 100));

    // Maliyet + asgari marj tabanı (KDV dahil) — iskonto bunu kıramaz.
    const costTotal = i.unitCost * qty;
    const floorInc = round2(costTotal * (1 + minMargin) * vatMult);
    if (priceInc < floorInc) priceInc = floorInc;
    // KRİTİK: paket ASLA perakendeden pahalı olamaz (yoksa "çok al az öde" tersine döner → birim fiyat > perakende).
    // Taban perakendeyi aşıyorsa (ürün ince marjlı) iskonto 0'a düşer, paket = perakende — markup YOK.
    if (priceInc > compareInc) priceInc = compareInc;
    disc = compareInc > 0 ? round2((1 - priceInc / compareInc) * 100) : 0;

    const totalProfit = round2(priceInc / vatMult - costTotal);
    out.push({
      qty,
      price: priceInc,
      // Üstü çizili "eski fiyat" yalnız gerçek indirim varsa (kazanç > 0); aksi halde 0 = gösterme.
      compare: compareInc > priceInc ? compareInc : 0,
      badge: badges[n] ?? "",
      gift: 0,
      totalProfit,
      discountPct: disc,
    });
  }
  return out;
}

/** Öneri kademelerini eklenti/DB şekline indirger (totalProfit/discountPct düşer). */
export function toBundleTiers(suggested: SuggestedTier[]): BundleTier[] {
  return suggested.map((t) => ({ qty: t.qty, price: t.price, compare: t.compare, badge: t.badge, gift: t.gift }));
}

/** Gelen ham veriyi güvenli BundleConfig'e çevirir (UI/REST girişleri için). */
export function normalizeBundle(raw: unknown): BundleConfig {
  const o = (raw ?? {}) as Record<string, unknown>;
  const tiersRaw = Array.isArray(o.tiers) ? o.tiers : [];
  const tiers: BundleTier[] = [];
  for (const t of tiersRaw) {
    const r = (t ?? {}) as Record<string, unknown>;
    const qty = Math.floor(Number(r.qty) || 0);
    if (qty < 1) continue;
    tiers.push({
      qty,
      price: Math.max(0, Number(r.price) || 0),
      compare: Math.max(0, Number(r.compare) || 0),
      badge: typeof r.badge === "string" ? r.badge.slice(0, 40) : "",
      gift: Math.floor(Number(r.gift) || 0),
    });
  }
  return {
    enabled: !!o.enabled && tiers.length > 0,
    heading: typeof o.heading === "string" ? o.heading.slice(0, 160) : "",
    tiers,
  };
}
