// 3D Baskı Avcısı — saf kurallar (istemci de import eder): yazıcı sınırları, maliyet/kâr, A1'e sığma, AI istemi +
// yanıt doğrulama, model sitesi arama linkleri. Ağ/DB yok.

/** Yazıcı: Bambu Lab A1 Combo (AMS lite). Hacim mm; AMS lite TPU'yu beslemez (tek renk, harici makara). */
export const PRINTER = { name: "Bambu Lab A1 Combo", bed: { x: 256, y: 256, z: 256 }, maxColors: 4, materials: ["PLA", "PETG", "TPU"] as const } as const;
export type HunterMaterial = (typeof PRINTER.materials)[number];

export interface HunterSettings {
  /** Filament fiyatı ₺/kg (KDV dahil alınan fiyat — maliyet olarak). */
  filamentPerKg: number;
  /** Fire/destek payı (%) — gram tahminine eklenir. */
  wastePct: number;
  /** Ortalama çekiş (W) — A1 PLA baskıda ~95 W. */
  printerWatts: number;
  /** Elektrik ₺/kWh. */
  kwhPrice: number;
  /** Makine yıpranma/bakım payı ₺/saat (nozul, PEI, kayış…). */
  wearPerHour: number;
  /** Ambalaj ₺/adet. */
  packaging: number;
  /** İşçilik/temizlik ₺/adet (destek sökme, zımpara, paketleme). */
  labor: number;
  /** Hedef kâr (%; maliyet üzerine, KDV hariç). */
  targetMarginPct: number;
  /** Satış KDV oranı (%). */
  vatRate: number;
}

export const DEFAULT_HUNTER_SETTINGS: HunterSettings = {
  filamentPerKg: 650, wastePct: 10, printerWatts: 95, kwhPrice: 3.5, wearPerHour: 2, packaging: 8, labor: 10, targetMarginPct: 60, vatRate: 20,
};

const num = (v: unknown, def: number, min: number, max: number) => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
};

export function normalizeHunterSettings(raw: unknown): HunterSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_HUNTER_SETTINGS;
  return {
    filamentPerKg: num(o.filamentPerKg, d.filamentPerKg, 50, 20000),
    wastePct: num(o.wastePct, d.wastePct, 0, 200),
    printerWatts: num(o.printerWatts, d.printerWatts, 10, 2000),
    kwhPrice: num(o.kwhPrice, d.kwhPrice, 0, 100),
    wearPerHour: num(o.wearPerHour, d.wearPerHour, 0, 1000),
    packaging: num(o.packaging, d.packaging, 0, 10000),
    labor: num(o.labor, d.labor, 0, 10000),
    targetMarginPct: num(o.targetMarginPct, d.targetMarginPct, 0, 1000),
    vatRate: num(o.vatRate, d.vatRate, 0, 100),
  };
}

export interface SizeMm { w: number; d: number; h: number }

/** Yatağa sığar mı? Nesne döndürülebilir: kenarlar büyükten küçüğe eşlenir (5 mm güvenlik payı). */
export function fitsPrinter(size: SizeMm | null | undefined): "yes" | "no" | "unknown" {
  if (!size || !(size.w > 0 && size.d > 0 && size.h > 0)) return "unknown";
  const s = [size.w, size.d, size.h].sort((a, b) => b - a);
  const b = [PRINTER.bed.x, PRINTER.bed.y, PRINTER.bed.z].map((v) => v - 5).sort((a, c) => c - a);
  return s.every((v, i) => v <= b[i]) ? "yes" : "no";
}

export interface HunterCost { filament: number; energy: number; wear: number; packaging: number; labor: number; total: number }

/** Bir adet maliyeti (₺, KDV hariç sayılır). grams = model ağırlığı (fire eklenir), hours = baskı süresi. */
export function printCost(grams: number, hours: number, s: HunterSettings, quantityPerPlate = 1): HunterCost {
  const g = Math.max(0, grams) * (1 + s.wastePct / 100);
  const q = Math.max(1, Math.floor(quantityPerPlate));
  const r = (v: number) => Math.round(v * 100) / 100;
  const filament = r((g / 1000) * s.filamentPerKg);
  const energy = r(((Math.max(0, hours) * s.printerWatts) / 1000) * s.kwhPrice / q);
  const wear = r((Math.max(0, hours) * s.wearPerHour) / q);
  const total = r(filament + energy + wear + s.packaging + s.labor);
  return { filament, energy, wear, packaging: s.packaging, labor: s.labor, total };
}

/** Hedef marjla önerilen KDV dahil satış fiyatı: …9 ile biten tam sayıya yukarı yuvarlanır (en az 19 ₺). */
export function suggestedSale(cost: number, s: HunterSettings): number {
  const raw = cost * (1 + s.targetMarginPct / 100) * (1 + s.vatRate / 100);
  return Math.max(19, Math.ceil((raw + 1) / 10) * 10 - 1);
}

/** KDV dahil satıştan kâr (₺, KDV hariç) ve maliyete göre %. */
export function profitOf(cost: number, saleIncVat: number, vatRate: number): { profit: number; pct: number } {
  const ex = saleIncVat / (1 + vatRate / 100);
  const profit = Math.round((ex - cost) * 100) / 100;
  return { profit, pct: cost > 0 ? Math.round((profit / cost) * 1000) / 10 : 0 };
}

// ── Model sitesi arama linkleri (kullanıcı kendi tarayıcısında açar; sunucu bu sitelere istek ATMAZ) ──
export const SEARCH_SITES = [
  { key: "makerworld", label: "MakerWorld", url: (q: string) => `https://makerworld.com/en/search/models?keyword=${encodeURIComponent(q)}` },
  { key: "printables", label: "Printables", url: (q: string) => `https://www.printables.com/search/models?q=${encodeURIComponent(q)}` },
  { key: "thingiverse", label: "Thingiverse", url: (q: string) => `https://www.thingiverse.com/search?q=${encodeURIComponent(q)}&type=things&sort=relevant` },
  { key: "cults3d", label: "Cults3D", url: (q: string) => `https://cults3d.com/en/search?q=${encodeURIComponent(q)}` },
] as const;

// ── AI fikir üretimi ──
export interface HunterIdea {
  /** Kaynak ürün sıra numaraları (1'den) — istemde verilen listeye göre. */
  sources: number[];
  title: string;
  /** Neden bu ürünü alan bunu da alır (müşteri gözüyle, kısa). */
  why: string;
  material: HunterMaterial;
  colors: number;
  sizeMm: SizeMm | null;
  grams: number;
  hours: number;
  /** Bir tablaya kaç adet sığar (maliyet bölüşümü). */
  perPlate: number;
  supports: boolean;
  /** Türkiye'de benzer ürünün tahmini perakende fiyatı (₺, KDV dahil) — AI tahmini, doğrulanmamış. */
  marketPrice: number | null;
  /** Model sitesinde aranacak İngilizce kelimeler (1-3 ifade). */
  searchEn: string[];
  /** Türkçe arama ifadesi. */
  searchTr: string[];
  /** Kendimiz modellersek: ölçülü, yapılabilir kısa tasarım tarifi (Türkçe). */
  designBrief: string;
  /** Riskler / dikkat (sade Türkçe). */
  risks: string[];
  /** Beklenen satış potansiyeli 1-5 (AI görüşü). */
  potential: number;
}

export const HUNTER_SYSTEM = `Sen Türkiye'de bir e-ticaret mağazasının ürün geliştirme danışmanısın. Mağaza sahibinin evinde ${PRINTER.name} 3D yazıcı var
(baskı hacmi ${PRINTER.bed.x}×${PRINTER.bed.y}×${PRINTER.bed.z} mm, en çok ${PRINTER.maxColors} renk, PLA / PETG / TPU). Amaç: mağazada SATILAN ürünleri alan
müşteriye "bunu da al" diye gösterilecek, bu yazıcıda basılıp YÜKSEK KÂRLA satılabilecek TAMAMLAYICI ürünler bulmak.

KURALLAR:
- Fikir, kaynak ürünle GERÇEKTEN birlikte kullanılan bir şey olmalı (düzenleyici, tutucu, stand, kap, şablon, aparat, koruyucu, yedek parça/aksesuar).
- Yalnız bu yazıcıda basılabilen, tek parça ya da az parçalı, destek ihtiyacı düşük, montajı kolay ürünler. Hacme sığmayanı önerme.
- YASAK: elektrikli/elektronik parça gerektiren, gıdayla doğrudan temas eden (kap, bardak, kesici), ısıya maruz kalan, taşıyıcı/güvenlik parçası,
  silah, tıbbi ürün, 3 yaş altına uygun olmayan küçük parçalı oyuncak, kesici/keskin ürün (çocuk makası gibi bir aletin KENDİSİ değil; ona tutucu/düzenleyici olabilir),
  tanınmış marka/logo/çizgi film-oyun-film karakteri.
- Kaynak ürün bir marka ürünüyse fikir adında o markayı kullanma ("… ile uyumlu" ancak kesinse ve gerekiyorsa açıklamada).
- Gram ve süre gerçekçi olsun (PLA, %15 doluluk, 0.2 mm katman, A1 standart hızı). Emin değilsen tahmini yaz, abartma.
- marketPrice: Türkiye'de benzer ürünün tipik perakende fiyatı (TL, KDV dahil); bilmiyorsan null.
- searchEn: model sitelerinde (MakerWorld, Printables, Thingiverse) aranacak kısa İngilizce ifadeler; searchTr: Türkçe ifade.
- designBrief: kendimiz modellersek ölçülü, uygulanabilir tarif (ana ölçüler mm, duvar kalınlığı, bölme sayısı, baskı yönü).
- Aynı fikri tekrarlama; verilen "ZATEN ÖNERİLDİ" listesindekileri önerme.
- Dil sade Türkçe; abartılı pazarlama dili yok.

ÇIKTI: SADECE geçerli JSON:
{"ideas":[{"sources":[1],"title":"Kısa Türkçe ürün adı","why":"1-2 cümle","material":"PLA","colors":1,"sizeMm":{"w":120,"d":80,"h":60},"grams":45,"hours":2.5,"perPlate":1,"supports":false,"marketPrice":149,"searchEn":["..."],"searchTr":["..."],"designBrief":"...","risks":["..."],"potential":4}]}`;

export interface HunterPromptSource { name: string; category: string | null; brand: string | null; description: string; units: number; coBought: string[] }

export function buildHunterPrompt(sources: HunterPromptSource[], perSource: number, existing: string[], note?: string): string {
  const lines = sources.map((s, i) => [
    `${i + 1}. ${s.name}`,
    s.category ? `   Kategori: ${s.category}` : "",
    s.brand ? `   Marka: ${s.brand}` : "",
    s.units ? `   Satılan adet: ${s.units}` : "",
    s.description ? `   Açıklama: ${s.description.slice(0, 300)}` : "",
    s.coBought.length ? `   Aynı siparişte birlikte alınanlar: ${s.coBought.slice(0, 8).join("; ")}` : "",
  ].filter(Boolean).join("\n"));
  return [
    `KAYNAK ÜRÜNLER (mağazada satılanlar):\n${lines.join("\n")}`,
    `\nHer kaynak ürün için ${perSource} fikir üret (birden çok kaynağa uyan fikirde sources'a hepsini yaz).`,
    existing.length ? `\nZATEN ÖNERİLDİ (tekrarlama):\n${existing.slice(0, 120).map((t) => `- ${t}`).join("\n")}` : "",
    note?.trim() ? `\nMAĞAZA SAHİBİNİN NOTU (öncelikli): ${note.trim().slice(0, 600)}` : "",
  ].filter(Boolean).join("\n");
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const strArr = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map((x) => str(x, each)).filter(Boolean).slice(0, n);
const RISKY = /(?<![\p{L}\d])(orijinal|original|lisanslı|resmi ürün|en ucuz)(?![\p{L}\d])/giu;
const key = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\d]+/gu, " ").trim();

/** AI yanıtını doğrular. sourceCount = istemdeki kaynak sayısı; existing = tekrar sayılacak başlıklar. */
export function normalizeHunterIdeas(raw: unknown, sourceCount: number, existing: string[] = []): HunterIdea[] {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(o.ideas) ? o.ideas : Array.isArray(raw) ? (raw as unknown[]) : [];
  const seen = new Set(existing.map(key));
  const out: HunterIdea[] = [];
  for (const it of list) {
    if (!it || typeof it !== "object") continue;
    const x = it as Record<string, unknown>;
    const title = str(x.title, 140).replace(RISKY, "").replace(/\s{2,}/g, " ").trim();
    if (!title || seen.has(key(title))) continue;
    const sources = [...new Set((Array.isArray(x.sources) ? x.sources : [x.sources]).map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= sourceCount))];
    if (!sources.length) continue;
    const mat = str(x.material, 10).toUpperCase();
    const material: HunterMaterial = (PRINTER.materials as readonly string[]).includes(mat) ? (mat as HunterMaterial) : "PLA";
    const sz = (x.sizeMm && typeof x.sizeMm === "object" ? x.sizeMm : {}) as Record<string, unknown>;
    const w = num(sz.w, 0, 0, 2000), d = num(sz.d, 0, 0, 2000), h = num(sz.h, 0, 0, 2000);
    const mp = x.marketPrice == null ? null : num(x.marketPrice, 0, 0, 100000);
    seen.add(key(title));
    out.push({
      sources, title, why: str(x.why, 400),
      material, colors: Math.round(num(x.colors, 1, 1, material === "TPU" ? 1 : PRINTER.maxColors)),
      sizeMm: w && d && h ? { w, d, h } : null,
      grams: Math.round(num(x.grams, 0, 0, 5000) * 10) / 10,
      hours: Math.round(num(x.hours, 0, 0, 200) * 10) / 10,
      perPlate: Math.round(num(x.perPlate, 1, 1, 100)),
      supports: x.supports === true,
      marketPrice: mp && mp > 0 ? Math.round(mp) : null,
      searchEn: strArr(x.searchEn, 3, 80), searchTr: strArr(x.searchTr, 2, 80),
      designBrief: str(x.designBrief, 1200), risks: strArr(x.risks, 4, 300),
      potential: Math.round(num(x.potential, 3, 1, 5)),
    });
  }
  return out.slice(0, 60);
}

/** Kayıtlı fikir verisi (jsonb) → HunterIdea alanları (eksikse güvenli varsayılan). Arayüz okur. */
export function ideaFromData(title: string, data: Record<string, unknown>): Omit<HunterIdea, "sources"> {
  const n = normalizeHunterIdeas({ ideas: [{ ...data, title, sources: [1] }] }, 1);
  const i = n[0];
  if (i) { const { sources: _s, ...rest } = i; void _s; return rest; }
  return { title, why: "", material: "PLA", colors: 1, sizeMm: null, grams: 0, hours: 0, perPlate: 1, supports: false, marketPrice: null, searchEn: [], searchTr: [], designBrief: "", risks: [], potential: 3 };
}

/** "Baskılı Ürün Ekle" penceresine gidecek not (AI içerik üretimine bağlam). */
export function ideaNote(idea: Omit<HunterIdea, "sources">, sourceNames: string[]): string {
  const parts = [
    `Ürün: ${idea.title}.`,
    sourceNames.length ? `Şu ürünlerle birlikte kullanılır: ${sourceNames.slice(0, 3).join(", ")}.` : "",
    `${idea.material} ile basılır${idea.colors > 1 ? `, ${idea.colors} renk` : ""}.`,
    idea.sizeMm ? `Yaklaşık ölçü ${idea.sizeMm.w}×${idea.sizeMm.d}×${idea.sizeMm.h} mm.` : "",
  ];
  return parts.filter(Boolean).join(" ").slice(0, 600);
}
