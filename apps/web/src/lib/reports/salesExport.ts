// Satış Analizleri dışa aktarım satırları (saf): Excel sayfaları ve PDF (yazdırma) tabloları AYNI veriden üretilir.
import { marginPct, type DayRange } from "./salesRange";

export const SOURCE_LABEL: Record<string, string> = {
  woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkân",
};

export interface ExportSummary { orders: number; revenue: number; cost: number; profit: number; noProfitCount: number; profitRevenue: number }
export interface ExportProduct { name: string; sku: string | null; barcode: string | null; sources: string[]; units: number; orders: number; revenue: number; profit: number | null; profitRevenue: number; cancelledUnits: number; stock: number | null; lastSoldAt: string | null }
export interface ExportUnsold { name: string; sku: string | null; brand: string | null; category: string | null; stock: number; sites: number; price: number | null; publishedSince: string | null; lastSoldAt: string | null }
export interface ExportGroup { label: string; count: number; revenue: number; commission: number; profit: number }

export interface SalesExportData {
  range: DayRange; channelName: string | null;
  summary: ExportSummary; prev: ExportSummary; units: number; prevUnits: number;
  daily: { day: string; orders: number; revenue: number; profit: number; cancelled: number }[];
  products: ExportProduct[]; unsold: ExportUnsold[]; byChannel: ExportGroup[]; bySource: ExportGroup[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const trDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) : "");

export function summaryRows(d: SalesExportData): Record<string, unknown>[] {
  const s = d.summary, p = d.prev;
  const m = marginPct(s.profit, s.profitRevenue || s.revenue);
  return [
    { Başlık: "Dönem", Değer: `${d.range.from} — ${d.range.to}`, "Önceki dönem": "" },
    { Başlık: "Site", Değer: d.channelName ?? "Tüm siteler", "Önceki dönem": "" },
    { Başlık: "Sipariş (gerçekleşen)", Değer: s.orders, "Önceki dönem": p.orders },
    { Başlık: "Satılan adet", Değer: d.units, "Önceki dönem": d.prevUnits },
    { Başlık: "Ciro (₺)", Değer: r2(s.revenue), "Önceki dönem": r2(p.revenue) },
    { Başlık: "Ortalama sepet (₺)", Değer: s.orders ? r2(s.revenue / s.orders) : 0, "Önceki dönem": p.orders ? r2(p.revenue / p.orders) : 0 },
    { Başlık: "Maliyet (₺)", Değer: r2(s.cost), "Önceki dönem": r2(p.cost) },
    { Başlık: "Net kâr (₺)", Değer: r2(s.profit), "Önceki dönem": r2(p.profit) },
    { Başlık: "Marj (%)", Değer: m ?? "", "Önceki dönem": marginPct(p.profit, p.profitRevenue || p.revenue) ?? "" },
    { Başlık: "Kârı hesaplanamayan sipariş", Değer: s.noProfitCount, "Önceki dönem": p.noProfitCount },
  ];
}

export function productRows(list: ExportProduct[]): Record<string, unknown>[] {
  return list.map((p, i) => ({
    "Sıra": i + 1, "Ürün": p.name, SKU: p.sku ?? "", Barkod: p.barcode ?? "",
    Kanal: p.sources.map((s) => SOURCE_LABEL[s] ?? s).join(", "),
    Adet: p.units, "Sipariş": p.orders, "Ciro (₺)": r2(p.revenue),
    "Net kâr (₺)": p.profit == null ? "" : r2(p.profit), "Marj (%)": marginPct(p.profit, p.profitRevenue) ?? "",
    "İptal/iade adet": p.cancelledUnits, Stok: p.stock ?? "", "Son satış": trDate(p.lastSoldAt),
  }));
}

export function unsoldRows(list: ExportUnsold[]): Record<string, unknown>[] {
  return list.map((u) => ({
    "Ürün": u.name, SKU: u.sku ?? "", Marka: u.brand ?? "", Kategori: u.category ?? "", Stok: u.stock,
    "Site sayısı": u.sites, "Son gönderilen fiyat (₺)": u.price ?? "", "Yayında (ilk)": trDate(u.publishedSince),
    "Son satış (tüm zamanlar)": u.lastSoldAt ? trDate(u.lastSoldAt) : "Hiç satılmadı",
  }));
}

export function groupRows(list: ExportGroup[], labelFn: (l: string) => string = (l) => l): Record<string, unknown>[] {
  return list.map((g) => ({ Ad: labelFn(g.label), "Sipariş": g.count, "Ciro (₺)": r2(g.revenue), "Komisyon (₺)": r2(g.commission), "Net kâr (₺)": r2(g.profit), "Marj (%)": marginPct(g.profit, g.revenue) ?? "" }));
}

export function dailyRows(list: SalesExportData["daily"]): Record<string, unknown>[] {
  return list.map((d) => ({ Gün: d.day, "Sipariş": d.orders, "Ciro (₺)": r2(d.revenue), "Net kâr (₺)": r2(d.profit), "İptal/iade": d.cancelled }));
}

export function salesExportSheets(d: SalesExportData): { name: string; rows: Record<string, unknown>[] }[] {
  const empty = (rows: Record<string, unknown>[], msg: string) => (rows.length ? rows : [{ Bilgi: msg }]);
  return [
    { name: "Özet", rows: summaryRows(d) },
    { name: "En Çok Satanlar", rows: empty(productRows(d.products), "Dönemde satış yok") },
    { name: "Satılmayanlar", rows: empty(unsoldRows(d.unsold), "Yayında olup satılmayan ürün yok") },
    { name: "Günlük", rows: empty(dailyRows(d.daily), "Veri yok") },
    { name: "Siteler", rows: empty(groupRows(d.byChannel), "Veri yok") },
    { name: "Kaynaklar", rows: empty(groupRows(d.bySource, (l) => SOURCE_LABEL[l] ?? l), "Veri yok") },
  ];
}

export function salesExportFileName(r: DayRange, ext: "xlsx" | "pdf"): string {
  return `satis-analizleri-${r.from}_${r.to}.${ext}`;
}
