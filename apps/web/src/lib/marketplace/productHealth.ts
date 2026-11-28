// Pazaryeri ürün sağlığı (SAF; istemci de import eder). Mağaza aynası satırı + panelin beklediği fiyat/stok/maliyet → sorun listesi.
export type HealthIssue =
  | "rejected" | "pending" | "locked" | "off_sale_with_stock" | "stock_mismatch" | "price_mismatch"
  | "loss" | "no_image" | "short_title" | "buybox_lost" | "unlinked";
export type HealthLevel = "critical" | "warning" | "info";

export const HEALTH_META: Record<HealthIssue, { label: string; level: HealthLevel; hint: string }> = {
  rejected: { label: "Reddedildi", level: "critical", hint: "Trendyol ürünü onaylamadı; sebebi düzeltip yeniden gönderin." },
  locked: { label: "Kilitli / kara liste", level: "critical", hint: "Ürün Trendyol tarafından satışa kapatıldı." },
  loss: { label: "Zararına satış", level: "critical", hint: "Trendyol fiyatından komisyon düşünce maliyetin altında kalıyor." },
  stock_mismatch: { label: "Stok uyuşmuyor", level: "critical", hint: "Panelin gönderdiği stokla Trendyol'daki stok farklı (senkron bekliyor değil)." },
  price_mismatch: { label: "Fiyat uyuşmuyor", level: "warning", hint: "Trendyol'daki fiyat panelin hesapladığından %1'den fazla farklı." },
  off_sale_with_stock: { label: "Satışa kapalı (stok var)", level: "warning", hint: "Panelde stok var ama ürün Trendyol'da satışta değil." },
  pending: { label: "Onay bekliyor", level: "warning", hint: "Trendyol ürünü inceliyor." },
  buybox_lost: { label: "Buybox başka satıcıda", level: "warning", hint: "Aynı üründe daha ucuz satıcı var." },
  no_image: { label: "Görsel yok", level: "warning", hint: "Ürünün görseli yok; satış ihtimali düşer." },
  short_title: { label: "Başlık kısa", level: "info", hint: "30 karakterden kısa başlık aramada geri kalır." },
  unlinked: { label: "Panelle eşleşmemiş", level: "info", hint: "Fiyat/stok panelden yönetilmiyor; mağaza ürünlerinden eşleştirin." },
};

export interface HealthInput {
  status: string; title: string; image: string | null; salePrice: number | null; quantity: number; commission: number | null;
  buyboxOrder: number | null; buyboxMulti: boolean | null; linked: boolean; pending: boolean;
  /** Eşleşmişse panelin beklediği değerler (KDV dahil fiyat, adet, KDV dahil maliyet). */
  expectedPrice?: number | null; expectedQty?: number | null; costIncVat?: number | null; defaultCommissionPct?: number;
}

export function evaluateHealth(i: HealthInput): HealthIssue[] {
  const out: HealthIssue[] = [];
  if (i.status === "rejected") out.push("rejected");
  if (i.status === "locked" || i.status === "blacklisted") out.push("locked");
  if (i.status === "pending") out.push("pending");
  if (!i.image) out.push("no_image");
  if (i.title.trim().length > 0 && i.title.trim().length < 30) out.push("short_title");
  if (!i.linked) { out.push("unlinked"); return out; }
  const live = i.status === "on_sale" || i.status === "out_of_stock" || i.status === "off_sale";
  if (live && !i.pending) {
    if (i.expectedQty != null && i.expectedQty !== i.quantity) out.push("stock_mismatch");
    if (i.expectedPrice != null && i.expectedPrice > 0 && i.salePrice != null && Math.abs(i.salePrice - i.expectedPrice) / i.expectedPrice > 0.01) out.push("price_mismatch");
  }
  if (i.status === "off_sale" && (i.expectedQty ?? i.quantity) > 0) out.push("off_sale_with_stock");
  if (i.status === "on_sale" && i.salePrice != null && i.costIncVat != null && i.costIncVat > 0) {
    const c = (i.commission ?? i.defaultCommissionPct ?? 20) / 100;
    if (i.salePrice * (1 - c) < i.costIncVat) out.push("loss");
  }
  if (i.buyboxOrder != null && i.buyboxOrder > 1) out.push("buybox_lost");
  return out;
}

/** 0–100 sağlık puanı: kritik sorunu olmayan ürünlerin oranı, uyarılar yarım puan düşürür. */
export function healthScore(issueLists: HealthIssue[][]): number {
  if (!issueLists.length) return 100;
  let s = 0;
  for (const l of issueLists) {
    const lv = l.map((x) => HEALTH_META[x].level);
    s += lv.includes("critical") ? 0 : lv.includes("warning") ? 0.5 : 1;
  }
  return Math.round((s / issueLists.length) * 100);
}
