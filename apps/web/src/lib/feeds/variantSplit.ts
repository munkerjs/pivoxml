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

/** node içinde "a.b.c" yolundaki alt-değeri döndürür (dizi ise ilkini alır; leaf str'e indirger). */
function getByPath(node: Record<string, unknown>, path: string): string {
  let cur: unknown = node;
  for (const key of path.split(".")) {
    if (cur == null) return "";
    if (Array.isArray(cur)) cur = cur[0];
    if (cur == null || typeof cur !== "object") return "";
    cur = (cur as Record<string, unknown>)[key];
  }
  return str(cur);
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

/** Bir eksenin değeri: önce doğrudan yol (colorPath/sizePath), yoksa self-describing (nameN/valueN) etiket eşleşmesi. */
function resolveAxis(v: Record<string, unknown>, path: string | undefined, label: string | undefined): string {
  if (path) return getByPath(v, path);
  if (label) {
    const want = norm(label);
    for (let i = 1; i <= 10; i++) if (norm(str(v[`name${i}`])) === want) return str(v[`value${i}`]);
  }
  return "";
}

/**
 * Ürün düğümünü renk/beden varyantlarına böler. Kapalı / varyant yok / anlamlı bölünme yok → [base].
 * base: eşleştirmeden çıkan ürün. node: ham XML düğümü (varyant listesini buradan okur). cfg: feed ayarı.
 * Eksen değerleri feed'den SEÇİLEN yollarla (colorPath/sizePath/stockPath) çözülür; yol boşsa etiket-eşleşmesi.
 */
export function explodeVariants(base: FeedProductInput, node: Record<string, unknown>, cfg: VariantSplitConfig | null | undefined): FeedProductInput[] {
  if (!cfg?.enabled) return [base];
  const list = readList(node, cfg.listPath || DEF.listPath);
  if (list.length === 0) return [base];
  const stockPath = cfg.stockPath || DEF.stockPath;
  // Yol da etiket de yoksa varsayılan etiketlere (Renk/Beden) düş — kardelen self-describing yapısı çalışsın.
  const colorLabel = cfg.colorPath ? undefined : (cfg.colorLabel || DEF.colorLabel);
  const sizeLabel = cfg.sizePath ? undefined : (cfg.sizeLabel || DEF.sizeLabel);

  const out: FeedProductInput[] = [];
  const seen = new Set<string>();
  for (const v of list) {
    const color = resolveAxis(v, cfg.colorPath, colorLabel).trim();
    const sizeRaw = resolveAxis(v, cfg.sizePath, sizeLabel).trim();
    if (!color && !sizeRaw) continue; // bu satırda ayırt edici eksen yok
    const sizeVal = sizeRaw && !isStd(sizeRaw) ? sizeRaw : "";
    // Ad son-eki: Renk başlığı büyütülür, Beden verbatim (XL, 2XL); STD/boş atılır.
    const suffix = [color ? titleCaseTR(color) : "", sizeVal].filter(Boolean).join(" ");
    // Stok: ana pipeline ile AYNI sayı ayrıştırması (numStrOrNull money=true → binlik/ondalık sezgisi).
    const stockStr = getByPath(v, stockPath);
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
