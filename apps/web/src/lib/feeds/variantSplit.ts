// Feed "Varyanta böl": bir ürün düğümündeki renk/beden satırlarını AYRI havuz ürünlerine patlatır.
// Eşleştirmeden SONRA çalışır (mapping'den bağımsız): base ürünü klonlar, ad/SKU/stok'u varyanta göre ezer.
// Renk ada başlığı büyütülerek eklenir; beden verbatim (XL, 2XL); STD/boş beden ada eklenmez ve SKU son-eki almaz.
import { dataHash, numStrOrNull, type FeedProductInput, type VariantSplitConfig } from "@velocity/db";

const DEF = { listPath: "variants.variant", stockPath: "quantity", sizeLabel: "Beden", colorLabel: "Renk" };

// STD/tek-ebat/boş → gerçek beden sayılmaz (SKU son-eki + ad eki almaz).
const STD_RE = /^(std|standart|standard|tek\s*ebat|tek\s*beden|tek|onesize|one\s*size|-|none)?$/i;
const isStd = (v: string) => STD_RE.test(v.trim());

const trUpper = (s: string) => s.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
const trLower = (s: string) => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
const titleWord = (w: string) => (w ? trUpper(w[0]) + trLower(w.slice(1)) : w);
const titleCaseTR = (s: string) => s.split(/\s+/).map(titleWord).join(" ");
const norm = (s: string) => trLower(s.trim());

/** XML leaf değerini metne indirger (string / sayı / {#text}). */
function str(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) return str((v as Record<string, unknown>)["#text"]);
  return "";
}

/** node içinde "a.b.c" yolundaki değeri diziye indirger (tek düğüm → tek elemanlı dizi). */
function readList(node: Record<string, unknown>, path: string): Record<string, unknown>[] {
  let cur: unknown = node;
  for (const key of path.split(".")) {
    if (cur == null || typeof cur !== "object") return [];
    cur = (cur as Record<string, unknown>)[key];
  }
  if (cur == null) return [];
  const arr = Array.isArray(cur) ? cur : [cur];
  return arr.filter((x): x is Record<string, unknown> => x != null && typeof x === "object");
}

/** Bir varyant satırındaki eksenleri (name1/value1, name2/value2, …) toplar. */
function extractAxes(v: Record<string, unknown>): { label: string; value: string }[] {
  const axes: { label: string; value: string }[] = [];
  for (let i = 1; i <= 10; i++) {
    const value = str(v[`value${i}`]);
    if (value) axes.push({ label: str(v[`name${i}`]), value });
  }
  return axes;
}

/**
 * Ürün düğümünü renk/beden varyantlarına böler. Kapalı / varyant yok / anlamlı bölünme yok → [base].
 * base: eşleştirmeden çıkan ürün. node: ham XML düğümü (varyant listesini buradan okur). cfg: feed ayarı.
 */
export function explodeVariants(base: FeedProductInput, node: Record<string, unknown>, cfg: VariantSplitConfig | null | undefined): FeedProductInput[] {
  if (!cfg?.enabled) return [base];
  const list = readList(node, cfg.listPath || DEF.listPath);
  if (list.length === 0) return [base];
  const stockKey = cfg.stockPath || DEF.stockPath;
  const sizeLabel = norm(cfg.sizeLabel || DEF.sizeLabel);
  const colorLabel = norm(cfg.colorLabel || DEF.colorLabel);

  const out: FeedProductInput[] = [];
  const seen = new Set<string>();
  for (const v of list) {
    const axes = extractAxes(v);
    if (axes.length === 0) continue;
    const sizeAxis = axes.find((a) => norm(a.label) === sizeLabel) ?? axes[axes.length - 1];
    const sizeVal = sizeAxis && !isStd(sizeAxis.value) ? sizeAxis.value.trim() : "";
    // Ad son-eki: renk ekseni başlığı büyütülür, diğerleri (beden) verbatim; STD/boş atılır.
    const suffix = axes
      .map((a) => {
        const val = a.value.trim();
        if (!val || isStd(val)) return "";
        return norm(a.label) === colorLabel ? titleCaseTR(val) : val;
      })
      .filter(Boolean)
      .join(" ");
    // Stok: ana pipeline ile AYNI sayı ayrıştırması (numStrOrNull money=true → binlik/ondalık sezgisi);
    // salt replace(",",".") "1.679" (=1679) gibi binlikli değerleri 1000× yanlış okurdu.
    const stockStr = str(v[stockKey] ?? "");
    const stockParsed = stockStr === "" ? null : numStrOrNull(stockStr, { money: true });
    const stock = stockParsed == null ? (base.stock ?? null) : (Math.trunc(Number(stockParsed)) || 0);
    const mv = sizeVal ? `${base.matchValue}_${sizeVal}` : base.matchValue;
    if (seen.has(mv)) continue; // aynı beden iki kez → tek kart
    seen.add(mv);
    const name = suffix ? `${(base.name ?? "").trim()} ${suffix}`.replace(/\s+/g, " ").trim() : (base.name ?? null);
    const sku = base.sku ? (sizeVal ? `${base.sku}_${sizeVal}` : base.sku) : mv;
    out.push({
      ...base,
      name,
      sku,
      matchValue: mv,
      stock,
      // Klon başına dataHash: base hash + ad + mv + stok → per-beden stok/ad değişimi upsert'te yakalanır.
      // (base.dataHash per-beden stoğu İÇERMEZ; salt kopyalasak beden stok güncellemesi atlanırdı.)
      dataHash: dataHash({ base: base.dataHash ?? "", name, mv, stock }, base.images ?? []),
    });
  }
  // NOT: tek varyant base ile aynı ad/SKU'ya çözülse bile klonu döndürürüz (base'e GERİ DÖNMEYİZ) —
  // çünkü klonun stoğu varyant satırından gelir ve dataHash'i ona duyarlıdır; base'e dönmek bu stoğu
  // ve hash duyarlılığını atıp per-beden stok güncellemesini kalıcı olarak kaçırırdı (STD tek-beden vakası).
  return out.length ? out : [base];
}
