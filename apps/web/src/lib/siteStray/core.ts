// "Sitede açık kalmış ürün" günlük kontrolünün SAF kuralları (worker çağırır; ağ/DB yok).
// Neden var (2026-12-03, Lider): panelde "kaldırıldı" (XML'den düştü, stok 0 yazıldı sanılan) ya da panele hiç bağlı
// olmayan ürünler sitede stokta açık kalıp satıldı. Woo 2xx ≠ uygulandı; bağ eski koddan kopmuş olabilir.

/** Woo ürün yanıtının bu kontrolde kullanılan alanları. */
export interface WooStockState {
  status?: string | null;
  manage_stock?: boolean | null;
  stock_quantity?: number | null;
  stock_status?: string | null;
}

/** Bugün çalışmalı mı: İstanbul saati ≥ runHour ve bu kanal bugün henüz kontrol edilmedi. */
export function isStrayCheckDue(lastDate: string | null, today: string, hour: number, runHour = 7): boolean {
  return hour >= runHour && lastDate !== today;
}

/** Sitede satılabilir mi (stok 0'a çekilmesi gerekir mi). Taslak/çöp/özel ürün satılamaz → dokunma. */
export function isSellable(p: WooStockState): boolean {
  if (p.status && p.status !== "publish") return false;
  if (p.stock_status && p.stock_status !== "outofstock") return true;
  return p.manage_stock === true && (p.stock_quantity ?? 0) > 0;
}

/** Stok 0 yazımı GERÇEKTEN uygulandı mı (yeniden okunan değerle). */
export function isZeroApplied(p: WooStockState): boolean {
  if (p.status && p.status !== "publish") return true; // satışta değil → amaç zaten sağlandı
  return p.stock_status === "outofstock" && (p.manage_stock !== true || (p.stock_quantity ?? 0) <= 0);
}

/** Stok 0 gövdesi (markRemovedOnSites ile aynı; ürün SİLİNMEZ). */
export const ZERO_STOCK_BODY = { manage_stock: true, stock_quantity: 0, stock_status: "outofstock" } as const;

export interface StrayItem { name: string; sku: string | null; wooId: number; mscId?: string | null }

export interface StrayReport {
  channelId: string;
  channelName: string;
  /** Panelde kaldırılmış ama sitede açık → stok 0 yapıldı + doğrulandı. */
  zeroed: StrayItem[];
  /** Panele bağsız, tek kartlı, tedarikçide olmayan → karta bağlandı + stok 0. */
  linkedClosed: StrayItem[];
  /** Yazım yapılamadı / doğrulanamadı → yarın yeniden denenecek. */
  failed: StrayItem[];
  /** Otomatik kapatılmayan açık ürünler (panele bağsız ya da sitede sonradan düzenlenmiş; kullanıcı kararı). */
  unlinked: (StrayItem & { hint: string })[];
}

export interface StrayDigest { title: string; body: string; level: "info" | "warning" | "error"; link: string }

const MAX_LINES = 10;

function lines(items: (StrayItem & { hint?: string })[]): string {
  const shown = items.slice(0, MAX_LINES).map((i) => `• ${i.name || "(adsız ürün)"}${i.sku ? ` [${i.sku}]` : ""} — site no ${i.wooId}${i.hint ? ` (${i.hint})` : ""}`);
  if (items.length > MAX_LINES) shown.push(`… ve ${items.length - MAX_LINES} ürün daha`);
  return shown.join("\n");
}

/** Kanal başına TEK özet bildirim; hiçbir bulgu yoksa null. */
export function buildStrayDigest(r: StrayReport): StrayDigest | null {
  const closed = r.zeroed.length + r.linkedClosed.length;
  if (closed + r.failed.length + r.unlinked.length === 0) return null;
  const parts: string[] = [];
  if (r.zeroed.length) parts.push(`Panelde kaldırılmış görünüp sitede satışta kalan ${r.zeroed.length} ürünün stoğu 0 yapıldı (doğrulandı):\n${lines(r.zeroed)}`);
  if (r.linkedClosed.length) parts.push(`Panele bağlı olmayan ve tedarikçide artık bulunmayan ${r.linkedClosed.length} ürün kartına bağlanıp stoğu 0 yapıldı:\n${lines(r.linkedClosed)}`);
  if (r.failed.length) parts.push(`${r.failed.length} ürün kapatılamadı (site yanıtı uygulanmadı); yarın yeniden denenecek:\n${lines(r.failed)}`);
  if (r.unlinked.length) parts.push(`Sitede satışta olup panelin yönetmediği ${r.unlinked.length} ürün otomatik kapatılmadı (karar sizde). Fiyat/stoğu panelden güncellenmiyor; Site > Bağlantısız Ürünler'den bağlayın ya da sitede kapatın:\n${lines(r.unlinked)}`);
  const titleBits: string[] = [];
  if (closed) titleBits.push(`${closed} açık kalmış ürün kapatıldı`);
  if (r.failed.length) titleBits.push(`${r.failed.length} ürün kapatılamadı`);
  if (r.unlinked.length) titleBits.push(`${r.unlinked.length} ürün kontrol bekliyor`);
  return {
    title: `${r.channelName}: ${titleBits.join(", ")}`,
    body: parts.join("\n\n"),
    level: r.failed.length ? "error" : r.unlinked.length ? "warning" : "info",
    link: r.unlinked.length ? `/channels/${r.channelId}?tab=orphans` : `/channels/${r.channelId}?tab=sync`,
  };
}
