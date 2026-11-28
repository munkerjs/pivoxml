// Akakçe ürün sayfası ayrıştırıcı (SAF — worker ve sunucu import eder, ağ yok).
// Akakçe ürün sayfası satıcı listesini Astro bileşeni "PgViewContent"in props'una JSON olarak gömer
// (devalue biçimi: [0, değer] düz değer, [1, [...]] dizi). Biz yalnız bu herkese açık sayfayı okuruz;
// robots.txt ürün sayfalarına izin verir (/r/, /c/, /click/ vb. tıklama yollarına GİTMEYİZ). Bot korumasını aşmaya ÇALIŞMA.

export interface AkakceOffer {
  seller: string;
  sellerCode: number | null;
  /** Satıcının Akakçe'de görünen fiyatı (KDV dahil, kargo HARİÇ). */
  price: number;
  /** Kargo ücreti (yoksa / ücretsizse null). */
  ship: number | null;
  stock: number | null;
  badge: string | null;
  /** Satıcının ürün adı (paket adedi farkı için). */
  title: string | null;
  updatedAt: string | null;
  /** Bizim mağazamız mı (ourSellers ile eşleşti). */
  us: boolean;
}

export interface AkakceParsed {
  name: string | null;
  category: string | null;
  /** Sayfadaki toplam satıcı sayısı (liste bundan kısa olabilir). */
  totalSellers: number | null;
  /** Fiyata göre artan (Akakçe'nin varsayılan sırası). */
  offers: AkakceOffer[];
  lowestPrice1M: number | null;
}

export interface AkakcePosition {
  /** Bizim sıramız (1 = en ucuz); listede yoksak null. */
  ourRank: number | null;
  ourPrice: number | null;
  /** Bizim dışımızdaki en ucuz satıcı. */
  leader: AkakceOffer | null;
  sellerCount: number;
}

const ENT: Record<string, string> = { quot: '"', amp: "&", lt: "<", gt: ">", apos: "'", "#39": "'", "#x27": "'" };
function unescapeAttr(s: string): string {
  return s.replace(/&(quot|amp|lt|gt|apos|#39|#x27|#(\d+)|#x([0-9a-f]+));/gi, (m, k: string, dec?: string, hex?: string) => {
    if (dec) return String.fromCodePoint(parseInt(dec, 10));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return ENT[k.toLowerCase()] ?? m;
  });
}

/** Astro/devalue sarmalını çöz: [0, x] → x (nesnede alanlar da çözülür), [1, [...]] → dizi. */
export function unwrapDevalue(v: unknown): unknown {
  if (Array.isArray(v) && v.length === 2 && typeof v[0] === "number") {
    const [t, x] = v as [number, unknown];
    if (t === 1 && Array.isArray(x)) return x.map(unwrapDevalue);
    if (t === 0) {
      if (x && typeof x === "object" && !Array.isArray(x)) {
        return Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([k, y]) => [k, unwrapDevalue(y)]));
      }
      return x;
    }
  }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, y]) => [k, unwrapDevalue(y)]));
  }
  return v;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Mağaza adını kıyas için sadeleştir: "www.Faksfotokopi.com" / "faksfotokopi.com" / "Faksfotokopi" → "faksfotokopi". */
export function normalizeSeller(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .replace(/\.(com|net|org)(\.tr)?$|\.tr$/, "")
    .replace(/[^a-z0-9çğıöşü]/g, "");
}

/** Bizim satıcı adlarımız (virgül/satır ayrılmış metin + site adresleri) → sade küme. */
export function ourSellerSet(names: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const n of names) {
    for (const part of (n ?? "").split(/[,\n;]/)) {
      const k = normalizeSeller(part.trim());
      if (k.length >= 3) out.add(k);
    }
  }
  return out;
}

/** Bu adres Akakçe ürün sayfası mı? (…/kategori/en-ucuz-…-fiyati,<no>.html) */
export function isAkakceProductUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /(^|\.)akakce\.com$/i.test(u.hostname) && /,\d+\.html$/i.test(u.pathname);
  } catch { return false; }
}

/** Ürün sayfası HTML'i → satıcı listesi. Yapı bulunamazsa null (sayfa değişti / engel sayfası). */
export function parseAkakcePage(html: string, ours: Set<string> = new Set()): AkakceParsed | null {
  const m = html.match(/component-export="PgViewContent"[^>]*?\sprops="([^"]*)"/);
  if (!m) return null;
  let props: Record<string, unknown>;
  try {
    props = unwrapDevalue(JSON.parse(unescapeAttr(m[1]))) as Record<string, unknown>;
  } catch { return null; }
  const list = Array.isArray(props.initialPgList) ? (props.initialPgList as Record<string, unknown>[]) : null;
  if (!list) return null;
  const meta = (props.metadata ?? {}) as Record<string, unknown>;
  const info = ((props.initialFilter as Record<string, unknown> | undefined)?.info ?? {}) as Record<string, unknown>;
  const offers: AkakceOffer[] = [];
  for (const o of list) {
    const seller = str(o.vdName);
    const price = num(o.price);
    if (!seller || price == null || !(price > 0)) continue;
    const ship = num(o.shipPrice);
    offers.push({
      seller, sellerCode: num(o.vdCode), price, ship: ship != null && ship > 0 ? ship : null,
      stock: num(o.stock), badge: str(o.badge), title: str(o.pgName), updatedAt: str(o.lastUpdateTime),
      us: ours.has(normalizeSeller(seller)),
    });
  }
  offers.sort((a, b) => a.price - b.price);
  return {
    name: str(meta.name) ?? str(meta.h1),
    category: str(meta.ctName),
    totalSellers: num(info.totalPgCount) ?? num(meta.countOfPrCode),
    offers,
    lowestPrice1M: num(meta.lowestPrice1M),
  };
}

/** Sıramız: bizden kesin ucuz satıcı sayısı + 1 (eşit fiyatta birinci sayılırız — Akakçe de eşitte bizi üstte gösterebilir). */
export function akakcePosition(p: Pick<AkakceParsed, "offers" | "totalSellers">): AkakcePosition {
  const mine = p.offers.filter((o) => o.us);
  const ourPrice = mine.length ? Math.min(...mine.map((o) => o.price)) : null;
  const rivals = p.offers.filter((o) => !o.us);
  const leader = rivals.length ? rivals.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  const ourRank = ourPrice == null ? null : 1 + rivals.filter((o) => o.price < ourPrice - 0.005).length;
  return { ourRank, ourPrice, leader, sellerCount: Math.max(p.offers.length, p.totalSellers ?? 0) };
}
