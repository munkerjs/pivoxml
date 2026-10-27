// Adet-paketi teklifi — İNDİRİM-TABANLI şablon (site-bazlı fiyatlandırma için).
// Kademe = adet + indirim (% veya ₺). Mutlak fiyat SAKLANMAZ; her kanala o kanalın kendi
// KDV-dahil birim fiyatından resolveBundle() ile hesaplanır (site-bazlı fiyat kuralları doğru yansır).
// Eklentiye/siteye giden "resolved" şekil eskisiyle aynı: { qty, price, compare, badge, gift }.

export interface BundleTier {
  qty: number;               // adet
  discType: "pct" | "fixed"; // indirim tipi: yüzde / sabit ₺
  discVal: number;           // indirim değeri (0 = indirim yok)
  badge: string;             // rozet (En Popüler / En İyi Fiyat…)
  gift: number;              // hediye WooCommerce ürün ID'si — 0 = yok
}

export interface BundleConfig {
  enabled: boolean;
  heading: string;
  tiers: BundleTier[];
}

/** Eklentiye/siteye giden ÇÖZÜLMÜŞ kademe (mutlak fiyatlı). */
export interface ResolvedTier { qty: number; price: number; compare: number; badge: string; gift: number }
export interface ResolvedBundle { enabled: boolean; heading: string; tiers: ResolvedTier[] }

export const EMPTY_BUNDLE: BundleConfig = { enabled: false, heading: "", tiers: [] };

export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Bir kademeyi belirli bir KDV-dahil BİRİM fiyata göre mutlak fiyatlara çözer (site-bazlı push).
 * compare = "tek tek al" toplamı (birim × adet); price = indirimli. Paket ASLA perakendeyi aşmaz.
 */
export function resolveTier(t: BundleTier, unitInc: number): ResolvedTier {
  const base = round2(unitInc * t.qty);
  let price = base;
  if (t.discVal > 0) {
    price = t.discType === "fixed"
      ? Math.max(0, round2(base - t.discVal))
      : Math.max(0, round2(base * (1 - t.discVal / 100)));
  }
  if (price > base) price = base; // güvenlik: paket birim fiyatı perakendeyi geçemez
  return { qty: t.qty, price, compare: price < base ? base : 0, badge: t.badge, gift: t.gift };
}

/** Tüm paketi bir kanalın KDV-dahil birim fiyatına göre çöz. */
export function resolveBundle(cfg: BundleConfig, unitInc: number): ResolvedBundle {
  return { enabled: cfg.enabled, heading: cfg.heading, tiers: cfg.tiers.map((t) => resolveTier(t, unitInc)) };
}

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

export interface SuggestedTier {
  qty: number;
  discType: "pct" | "fixed";
  discVal: number;      // önerilen indirim (= gerçek % iskonto)
  badge: string;
  gift: number;
  totalProfit: number;  // MSC bazında bu kademede toplam net kâr (₺, bilgi)
  price: number;        // MSC-baz önizleme fiyatı (editör readout)
  compare: number;      // MSC-baz eski fiyat (0 = yok)
}

/**
 * Kâr-maksimum İNDİRİM önerisi: hacimle artan iskonto verir ama her kademe daima maliyet + asgari marj
 * üstünde kalır; paket birim fiyatı perakendeyi ASLA aşmaz. Çıktı = yüzde iskonto (site-bazlı uygulanır).
 * price/compare yalnız MSC-baz önizleme içindir (kaydedilen = discType/discVal).
 */
export function suggestBundleTiers(i: SuggestInput): SuggestedTier[] {
  const inc = i.orderIncrement && i.orderIncrement > 1 ? i.orderIncrement : 1;
  const levels = Math.max(1, i.levels ?? 3);
  const discounts = i.discounts ?? [0, 8, 15];
  // Rozet varsayılan YOK: "En Popüler / En İyi Fiyat" satış verisine dayanmadan iddia olur (Merchant yanlış beyan).
  // Kademe indirimini gösteren nötr etiket kullanıcı isterse eklenir.
  const badges = i.badges ?? ["", "", ""];
  const minMargin = (i.minMarginPct ?? 5) / 100;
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
    // Paket ASLA perakendeden pahalı olamaz → iskonto 0'a düşer (markup yok).
    if (priceInc > compareInc) priceInc = compareInc;
    disc = compareInc > 0 ? round2((1 - priceInc / compareInc) * 100) : 0;

    const totalProfit = round2(priceInc / vatMult - costTotal);
    out.push({
      qty,
      discType: "pct",
      discVal: disc,
      badge: badges[n] ?? "",
      gift: 0,
      totalProfit,
      price: priceInc,
      compare: compareInc > priceInc ? compareInc : 0,
    });
  }
  return out;
}

/** Öneri kademelerini şablon (indirim-tabanlı) şekle indirger (önizleme/kâr alanları düşer). */
export function toBundleTiers(suggested: SuggestedTier[]): BundleTier[] {
  return suggested.map((t) => ({ qty: t.qty, discType: t.discType, discVal: t.discVal, badge: t.badge, gift: t.gift }));
}

/**
 * Ham veriyi güvenli (indirim-tabanlı) BundleConfig'e çevirir. GERİYE UYUMLU: eski mutlak-fiyatlı
 * kayıtlarda (price/compare var, discVal yok) yüzde iskonto compare↔price'tan geri türetilir.
 */
export function normalizeBundle(raw: unknown): BundleConfig {
  const o = (raw ?? {}) as Record<string, unknown>;
  const tiersRaw = Array.isArray(o.tiers) ? o.tiers : [];
  const tiers: BundleTier[] = [];
  for (const t of tiersRaw) {
    const r = (t ?? {}) as Record<string, unknown>;
    const qty = Math.floor(Number(r.qty) || 0);
    if (qty < 1) continue;
    let discType: "pct" | "fixed" = r.discType === "fixed" ? "fixed" : "pct";
    let discVal = Math.max(0, Number(r.discVal) || 0);
    // LEGACY: discVal yok ama eski mutlak fiyat var → yüzdeye çevir (compare = birim×adet varsayımı).
    if (!("discVal" in r) && r.price != null && r.compare != null) {
      const cmp = Number(r.compare) || 0;
      const prc = Number(r.price) || 0;
      if (cmp > prc && prc > 0) { discVal = round2((1 - prc / cmp) * 100); discType = "pct"; }
    }
    tiers.push({
      qty,
      discType,
      discVal,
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
