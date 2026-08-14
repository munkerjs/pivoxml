// Seçili ürünlerden mantıklı 2 seviyeli kategori ağacı önerir (AI). Kullanıcı editörde düzenler.
// Tenant'ın kendi AI yapılandırmasını kullanır (getActiveAiConfigForTenant → generateText → extractJson).
import { getActiveAiConfigForTenant } from "@velocity/db";
import { generateText, extractJson } from "./generate";
import { uiStrings } from "@/lib/storefront/i18n";
import type { CategoryTree, CategoryNode } from "@/lib/storefront/types";

export interface CatSuggestInput {
  /** Seçili ürünler: id + ad + (varsa) mevcut kategori adı. */
  products: { id: string; name: string; category?: string }[];
  language?: string;
}

interface AiCat { name: string; children?: { name: string; productIds?: string[] }[]; productIds?: string[] }

const SYSTEM = `You organize an e-commerce catalog into a clean 2-level category tree. Return ONLY valid JSON,
no markdown. Rules: at most 8 top-level categories, each with 0-6 subcategories. Assign EVERY given product id
to exactly one node (prefer a subcategory when it fits, otherwise the top-level). Category names MUST be written
in the requested language, short and shopper-friendly (no SKUs, no brand-only names unless it's truly a brand hub).
Do not invent product ids — use only the ids provided.`;

function slugKey(prefix: string, i: number): string {
  return `${prefix}${i}`;
}

/** AI'nın önerdiği ağacı normalize et → CategoryTree (key'ler istemci-üretimi, WP term id değil). */
function toTree(ai: AiCat[], validIds: Set<string>): CategoryTree {
  const nodes: CategoryNode[] = [];
  const assign: Record<string, string> = {};
  let p = 0;
  for (const top of Array.isArray(ai) ? ai.slice(0, 8) : []) {
    if (!top?.name) continue;
    const pKey = slugKey("c", p++);
    nodes.push({ key: pKey, name: String(top.name).slice(0, 60) });
    for (const pid of top.productIds ?? []) {
      if (validIds.has(pid) && !assign[pid]) assign[pid] = pKey;
    }
    let c = 0;
    for (const sub of (top.children ?? []).slice(0, 6)) {
      if (!sub?.name) continue;
      const sKey = `${pKey}s${c++}`;
      nodes.push({ key: sKey, name: String(sub.name).slice(0, 60), parentKey: pKey });
      for (const pid of sub.productIds ?? []) {
        if (validIds.has(pid)) assign[pid] = sKey; // alt kategori üst kategoriyi ezer (daha spesifik)
      }
    }
  }
  return { nodes, assign };
}

/**
 * Deterministik: ürün kategorileri virgüllü YOL ise (ör. "Yazı Gereçleri,Kalem,Jel Kalem"),
 * ortak üst-terimleri paylaşan N-seviye hiyerarşi kurar (AI'sız, tam gruplama). Ürün en DERİN
 * (yaprak) düğüme atanır. Aynı yol-öneki → aynı düğüm (tekilleştirme) → böylece "Yazı Gereçleri →
 * Kalem → {Jel/Roller/Versatil}" tek ağaçta toplanır, her varyant ayrı düz kategori olmaz.
 */
export function buildCategoryTreeFromPaths(products: { id: string; category?: string }[]): CategoryTree {
  const nodes: CategoryNode[] = [];
  const assign: Record<string, string> = {};
  const keyByPath = new Map<string, string>(); // küçük-harf tam-yol → düğüm key
  let seq = 0;
  const norm = (s: string) => s.trim().replace(/\s+/g, " ");
  for (const p of products) {
    const segs = (p.category ?? "").split(",").map(norm).filter(Boolean);
    if (!segs.length) continue;
    let parentKey: string | undefined;
    let path = "";
    for (const seg of segs) {
      // Ayırıcı: kategori adında bulunamayacak birim-ayırıcı (U+001F) → segment adı ">" içerse bile
      // yol anahtarı çakışmaz (aksi hâlde "A>B,C" ile "A,B,C" aynı anahtara düşerdi).
      path = path ? `${path}${seg}` : seg;
      const pk = path.toLocaleLowerCase("tr");
      let key = keyByPath.get(pk);
      if (!key) {
        key = `p${seq++}`;
        keyByPath.set(pk, key);
        nodes.push({ key, name: seg.slice(0, 60), ...(parentKey ? { parentKey } : {}) });
      }
      parentKey = key;
    }
    if (parentKey && !assign[p.id]) assign[p.id] = parentKey; // en derin (yaprak) düğüme ata
  }
  return { nodes, assign };
}

/**
 * Seçili ürünler → kategori ağacı önerisi. Kategoriler virgüllü YOL ise deterministik hiyerarşi
 * (AI'sız). Değilse AI önerir; AI yoksa/başarısızsa mevcut kategori adlarından düz ağaç. Asla null dönmez.
 */
export async function suggestCategoryTree(tenantId: string, input: CatSuggestInput, opts?: { forceAi?: boolean }): Promise<CategoryTree> {
  const validIds = new Set(input.products.map((p) => p.id));

  // Kategoriler virgüllü yol içeriyorsa deterministik grupla (AI harcamadan tam hiyerarşi; #7-10).
  // forceAi: kullanıcı açıkça "AI ile öner" dediyse bu kısa-devreyi ATLA (aksi halde yol varken AI hiç çağrılmaz).
  if (!opts?.forceAi && input.products.some((p) => (p.category ?? "").includes(","))) {
    const pathTree = buildCategoryTreeFromPaths(input.products);
    if (pathTree.nodes.length) return pathTree;
  }
  const fallback = (): CategoryTree => {
    // Mevcut kategori adlarından düz ağaç (her benzersiz kategori bir kök düğüm).
    const byName = new Map<string, string>();
    const nodes: CategoryNode[] = [];
    const assign: Record<string, string> = {};
    let i = 0;
    const t = uiStrings(input.language);
    for (const p of input.products) {
      const name = (p.category ?? "").trim() || t.menuShop;
      let key = byName.get(name.toLocaleLowerCase("tr"));
      if (!key) { key = slugKey("c", i++); byName.set(name.toLocaleLowerCase("tr"), key); nodes.push({ key, name }); }
      assign[p.id] = key;
    }
    return { nodes, assign };
  };

  const cfg = await getActiveAiConfigForTenant(tenantId).catch(() => null);
  if (!cfg || input.products.length === 0) return fallback();

  const lang = (input.language ?? "tr_TR").toLowerCase().startsWith("tr") ? "Turkish" : "English";
  const list = input.products.slice(0, 300).map((p) => `${p.id}\t${p.name}${p.category ? `\t(${p.category})` : ""}`).join("\n");
  const user = [
    `Language for category names: ${lang}.`,
    `Products (id, name, current category):`,
    list,
    "",
    `Return JSON: [{ "name": "Top Category", "productIds": ["id",...], "children": [{ "name": "Sub", "productIds": ["id",...] }] }]`,
  ].join("\n");

  try {
    const raw = await generateText(cfg, SYSTEM, user, 4000, { feature: "category-tree" });
    const parsed = extractJson<AiCat[]>(raw);
    const tree = toTree(Array.isArray(parsed) ? parsed : [], validIds);
    // AI hiçbir geçerli düğüm/atama üretmediyse fallback.
    if (!tree.nodes.length) return fallback();
    // Atanmamış ürünleri bir "Diğer" köküne topla (kaybolmasın).
    const unassigned = input.products.filter((p) => !tree.assign[p.id]);
    if (unassigned.length) {
      const t = uiStrings(input.language);
      const otherKey = `c_other`;
      tree.nodes.push({ key: otherKey, name: t.menuShop });
      for (const p of unassigned) tree.assign[p.id] = otherKey;
    }
    return tree;
  } catch {
    return fallback();
  }
}
