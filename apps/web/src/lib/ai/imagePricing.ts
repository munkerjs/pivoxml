// Görsel üretim fiyatları (saf, istemci-güvenli). Gerçek maliyet kataloglardadır; yönetim (Yönetim > AI Modelleri >
// Görsel Üretim Fiyatları) müşteriye gösterilecek fiyatı model bazında belirler. Müşteri ekranları ve kullanım logunun
// "faturalanan" tutarı bu fiyatı kullanır; yönetim raporu gerçek maliyeti gösterir.
import { AI_MODELS } from "../imageStudio/aiCatalog";
import { BANNER_MODELS } from "../banners/catalog";
import { ENHANCE_OPTIONS } from "../imageStudio/settings";

/** Model id → müşteriye gösterilen USD (yoksa gerçek maliyet). */
export type ImagePriceMap = Record<string, number>;

export interface ImagePriceItem { id: string; label: string; costUsd: number; usedIn: string[] }

/** Fiyatlanan tüm görsel modelleri (aynı model birden çok yerde kullanılıyorsa tek satır, tek fiyat). */
export const IMAGE_PRICE_ITEMS: ImagePriceItem[] = (() => {
  const by = new Map<string, ImagePriceItem>();
  const add = (id: string, label: string, costUsd: number, where: string) => {
    const cur = by.get(id);
    if (cur) { if (!cur.usedIn.includes(where)) cur.usedIn.push(where); return; }
    by.set(id, { id, label, costUsd, usedIn: [where] });
  };
  for (const m of AI_MODELS) add(m.id, m.label, m.priceUsd, "Görsel Stüdyosu");
  for (const m of BANNER_MODELS) add(m.id, m.label, m.priceUsd, "Banner Yönetimi");
  for (const o of ENHANCE_OPTIONS) if (o.ai) add(o.id, o.label, o.priceUsd, "Netleştirme");
  return [...by.values()];
})();

/** Müşteriye gösterilen fiyat: yönetim fiyatı (geçerli sayıysa) yoksa gerçek maliyet. */
export function shownPrice(id: string, costUsd: number, map?: ImagePriceMap | null): number {
  const v = map?.[id];
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : costUsd;
}

/** Yönetim formundan gelen haritayı temizle: bilinen model, 0–100 USD, en fazla 4 ondalık. */
export function sanitizePriceMap(raw: unknown): ImagePriceMap {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ImagePriceMap = {};
  for (const it of IMAGE_PRICE_ITEMS) {
    const v = Number(r[it.id]);
    if (r[it.id] !== undefined && r[it.id] !== "" && Number.isFinite(v) && v >= 0 && v <= 100) out[it.id] = Math.round(v * 10000) / 10000;
  }
  return out;
}
