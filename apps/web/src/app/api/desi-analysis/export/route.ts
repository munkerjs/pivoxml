// Desi Analizi Excel: oturumdaki tenant + seçili site, ekrandaki filtrelerle (en fazla 30.000 satır).
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { listDesiRowsForExport, type DesiStatus } from "@velocity/db";
import { exportExcelRows } from "@/lib/excelManagement/export";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const STATUS: Record<string, string> = { loss: "Zarar", low: "Düşük Kâr", profit: "Kârlı", unknown: "Bilinmiyor" };
const SOURCE: Record<string, string> = { card: "Kart ölçüsü", manual: "Elle", ai: "AI tahmini", weight: "Yalnız ağırlık", unknown: "Bilinmiyor" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: string | null) => (v == null ? null : Number(v));

export async function GET(req: Request): Promise<Response> {
  const session = await auth();
  const tid = await currentTenantId();
  if (!session?.user || !tid) return new Response("Oturum gerekli", { status: 401 });
  const u = new URL(req.url);
  const channelId = u.searchParams.get("channelId") ?? "";
  if (!uuid.test(channelId)) return new Response("Site seçilmedi", { status: 400 });
  const status = u.searchParams.get("status");
  const rows = await listDesiRowsForExport(tid, channelId, {
    status: status && status in STATUS ? (status as DesiStatus) : undefined,
    source: u.searchParams.get("source") || undefined, search: u.searchParams.get("search") || undefined,
  });
  const data = rows.map((r) => ({
    "Ürün": r.name, "SKU": r.sku ?? "", "Kategori": r.category ?? "",
    "En (cm)": num(r.en), "Boy (cm)": num(r.boy), "Yükseklik (cm)": num(r.yukseklik), "Ağırlık (kg)": num(r.weight),
    "Desi": num(r.desi), "Ölçü Kaynağı": SOURCE[r.desiSource] ?? r.desiSource,
    "Kargo Ücreti (KDV hariç)": num(r.shippingCost), "Bize Kalan Kargo (KDV hariç)": num(r.shippingToUs),
    "Satış Fiyatı (KDV dahil)": num(r.salePrice), "Satış (KDV hariç)": num(r.saleExVat), "Net Maliyet": num(r.netCost),
    "Net Kâr": num(r.netProfit), "Durum": STATUS[r.status] ?? r.status, "Ürün Kartı": `/msc/${r.mscId}`,
  }));
  const bytes = exportExcelRows(data.length ? data : [{ "Ürün": "Kayıt yok" }]);
  return new Response(Buffer.from(bytes), { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="desi-analizi-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    "cache-control": "no-store",
  } });
}
