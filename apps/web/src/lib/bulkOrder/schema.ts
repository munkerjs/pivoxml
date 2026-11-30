// Ürün bazında "Toplu & Kurumsal Sipariş" kartı (saf; istemci de import eder). Kart master_stock_cards.bulk_order (0213) →
// Woo meta `_pm_bulk` (JSON) → Pivomart ≥0.2.44 `inc/core/Bulk.php` (PHP eşi; kural değişirse ikisini birlikte değiştir).
// mode: default = sitenin ayarı (Site > Tasarım > Pivomart > Satın alma), show = site kapalı olsa da bu üründe göster, hide = gizle.

export type BulkMode = "default" | "show" | "hide";
export interface BulkOrder { mode: BulkMode; label?: string; text?: string; url?: string; minQty?: number; wa?: string }

const txt = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Temizler; hiçbir şey ayarlanmamışsa (default + boş) null. */
export function normalizeBulkOrder(raw: unknown): BulkOrder | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const mode: BulkMode = o.mode === "show" || o.mode === "hide" ? o.mode : "default";
  const out: BulkOrder = { mode };
  if (mode !== "hide") {
    const label = txt(o.label, 120); if (label) out.label = label;
    const text = txt(o.text, 240); if (text) out.text = text;
    const url = typeof o.url === "string" ? o.url.trim() : "";
    if (url && /^(https?:\/\/|mailto:|tel:|\/)[^\s"<>]*$/i.test(url)) out.url = url.slice(0, 500);
    const min = Math.floor(Number(o.minQty));
    if (Number.isFinite(min) && min > 1) out.minQty = Math.min(min, 1_000_000);
    const wa = txt(o.wa, 300); if (wa) out.wa = wa;
  }
  return mode === "default" && Object.keys(out).length === 1 ? null : out;
}

export function bulkOrderUrlError(url: string): string | null {
  const u = url.trim();
  return !u || /^(https?:\/\/|mailto:|tel:|\/)[^\s"<>]*$/i.test(u) ? null : "Bağlantı https://, mailto:, tel: ya da / ile başlamalı.";
}

/** Woo meta: ayar varsa her yayında, yoksa yalnız kaldırma bekliyorsa (""). */
export function bulkOrderMetaFor(msc: { bulkOrder?: unknown }, pending?: string[] | null): { key: string; value: string }[] {
  if (!msc.bulkOrder && !(pending ?? []).includes("bulkOrder")) return [];
  const b = normalizeBulkOrder(msc.bulkOrder);
  return [{ key: "_pm_bulk", value: b ? JSON.stringify(b) : "" }];
}
