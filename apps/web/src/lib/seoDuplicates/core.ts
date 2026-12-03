// SEO > Aynı Adlı Ürünler — SAF kurallar (istemci de import eder).
// Bir sitede adı birebir aynı yayındaki ürünler bir grup oluşturur. Grup türü ne yapılacağını belirler:
//  merge    : manuel kart + tedarikçi kartı, stok kodu ya da barkod aynı → aynı ürün. Tedarikçi kartının sitedeki
//             kopyası taslağa alınıp manuel ürüne yönlendirilir, manuel kart tedarikçiye bağlanır (mevcut birleştirme).
//  twin     : en çok bir farklı barkod + (tek tedarikçi ya da tek stok kodu) → aynı ürünün iki sayfası. Biri kalır,
//             diğerleri taslağa alınıp kalana yönlendirilir (Google'da tek sayfa).
//  distinct : her kartın barkodu var ve farklı → başka ürünler (renk/ölçü/model). Adlar ayırt edilmeli.
//  review   : karar verilemiyor (barkodların bir kısmı eksik ve farklı / stok kodları farklı). Kullanıcı bakar.

export type DupKind = "merge" | "twin" | "distinct" | "review";

export interface DupCard {
  mscId: string; name: string; sku: string | null; barcode: string | null;
  manual: boolean; supplier: string | null; feedProductId: string | null;
  stock: number | null; wooId: number | null; impressions: number; createdAt: string;
}

export interface DupGroup {
  key: string; name: string; cards: DupCard[]; kind: DupKind;
  /** Kalacak kart (merge: manuel kart; twin: en değerli sayfa). */
  keepId: string | null;
  /** Sitede kapatılacak kartlar (merge: birleşecek tedarikçi kartı). */
  closeIds: string[];
  reason: string;
}

export const normGtin = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, "").replace(/^0+/, "");
export const normSku = (v: string | null | undefined) => (v ?? "").trim().toLocaleLowerCase("tr");
export const nameKey = (v: string) => v.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");

/** Kalacak sayfa önceliği: Google gösterimi → barkodlu → stoklu → manuel → en eski. */
export function keepOrder(a: DupCard, b: DupCard): number {
  return (b.impressions - a.impressions)
    || (Number(!!normGtin(b.barcode)) - Number(!!normGtin(a.barcode)))
    || (Number((b.stock ?? 0) > 0) - Number((a.stock ?? 0) > 0))
    || (Number(b.manual) - Number(a.manual))
    || a.createdAt.localeCompare(b.createdAt)
    || a.mscId.localeCompare(b.mscId);
}

function samePair(a: DupCard, b: DupCard): boolean {
  const sa = normSku(a.sku), sb = normSku(b.sku), ga = normGtin(a.barcode), gb = normGtin(b.barcode);
  return (!!sa && sa === sb) || (!!ga && ga === gb);
}

export function classifyGroup(cards: DupCard[]): Omit<DupGroup, "key" | "name" | "cards"> {
  const manual = cards.filter((c) => c.manual), feed = cards.filter((c) => !c.manual && c.feedProductId);
  for (const m of manual) {
    const f = feed.find((x) => samePair(m, x));
    if (f) return { kind: "merge", keepId: m.mscId, closeIds: [f.mscId], reason: "Manuel kart ile tedarikçi kartı aynı ürün (stok kodu/barkod aynı). Tedarikçi kartının sitedeki kopyası kapanır, manuel kart tedarikçiye bağlanır; fiyat/stok artık tedarikçiden gelir." };
  }
  const barcodes = new Set(cards.map((c) => normGtin(c.barcode)).filter(Boolean));
  const missing = cards.some((c) => !normGtin(c.barcode));
  if (barcodes.size >= 2 && !missing) return { kind: "distinct", keepId: null, closeIds: [], reason: "Barkodları farklı: büyük ihtimalle başka ürünler (renk, ölçü, model). Adlarına ayırt edici bilgi eklenmeli." };
  if (barcodes.size >= 2) return { kind: "review", keepId: null, closeIds: [], reason: "Barkodların bir kısmı farklı, bir kısmı eksik. Aynı ürün mü, elle bakın." };
  const suppliers = new Set(cards.map((c) => c.supplier ?? (c.manual ? "manuel" : "")));
  const skus = new Set(cards.map((c) => normSku(c.sku)).filter(Boolean));
  if (suppliers.size <= 1 || skus.size <= 1) {
    const sorted = [...cards].sort(keepOrder);
    return { kind: "twin", keepId: sorted[0].mscId, closeIds: sorted.slice(1).map((c) => c.mscId), reason: "Aynı ürünün sitede birden çok sayfası var. En değerli sayfa kalır, diğerleri taslağa alınıp ona yönlendirilir (Google'da tek sayfa)." };
  }
  return { kind: "review", keepId: null, closeIds: [], reason: "Farklı tedarikçilerden, stok kodları farklı ve barkodsuz. Aynı ürün mü, elle bakın." };
}

export function buildGroups(cards: DupCard[]): DupGroup[] {
  const by = new Map<string, DupCard[]>();
  for (const c of cards) { const k = nameKey(c.name); if (!k) continue; (by.get(k) ?? by.set(k, []).get(k)!).push(c); }
  const out: DupGroup[] = [];
  for (const [key, list] of by) {
    if (list.length < 2) continue;
    out.push({ key, name: list[0].name, cards: [...list].sort(keepOrder), ...classifyGroup(list) });
  }
  const rank: Record<DupKind, number> = { merge: 0, twin: 1, review: 2, distinct: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || b.cards.length - a.cards.length || a.name.localeCompare(b.name, "tr"));
}

export const DUP_KIND_LABEL: Record<DupKind, string> = {
  merge: "Tedarikçiye bağla (birleştir)", twin: "Aynı ürün, kopyayı kapat", distinct: "Farklı ürünler, adları ayır", review: "Elle bakılmalı",
};
