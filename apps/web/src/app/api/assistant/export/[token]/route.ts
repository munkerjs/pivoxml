// Pivo Asistan Excel indirme: imzalı bağlantı + oturumdaki tenant eşleşmeli. Filtreler indirme anında yeniden çalışır.
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { exportAssistantProducts, validateAssistantQuery } from "@velocity/db";
import { verifyAssistantExport } from "@/lib/assistant/exportToken";
import { exportExcelRows } from "@/lib/excelManagement/export";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const MARGIN: Record<string, string> = { percent: "%", fixed: "₺", multiplier: "×" };

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const session = await auth();
  const tenantId = await currentTenantId();
  if (!session?.user || !tenantId) return new Response("Oturum gerekli", { status: 401 });
  const { token } = await params;
  const v = verifyAssistantExport(token);
  if (!v || v.tenantId !== tenantId) return new Response("Bağlantı geçersiz veya süresi dolmuş", { status: 404 });
  let query;
  try { query = validateAssistantQuery(v.query); } catch { return new Response("Geçersiz sorgu", { status: 400 }); }
  const rows = await exportAssistantProducts(tenantId, query);
  const base = process.env.APP_URL || process.env.PUBLIC_APP_URL || "";
  const data = rows.map((r) => {
    const en = num(r.en), boy = num(r.boy), yuk = num(r.yukseklik), kg = num(r.weight);
    const hacimDesi = en && boy && yuk ? Math.round(((en * boy * yuk) / 3000) * 10) / 10 : null;
    return {
      "Ürün": r.name ?? "",
      "SKU": r.sku ?? "",
      "Barkod": r.barcode ?? "",
      "Marka": r.brand ?? "",
      "Kategori": r.category ?? "",
      "Stok": num(r.stock),
      "Satış Fiyatı (son gönderilen)": num(r.sale_price),
      "Tedarikçi Liste Fiyatı": num(r.list_price),
      "Ekstra Kâr": r.margin_value == null ? "" : `${MARGIN[String(r.margin_type)] ?? ""}${r.margin_value}`,
      "Ağırlık (kg)": kg,
      "Hacimsel Desi (ölçüden)": hacimDesi,
      "Siteler": r.sites ?? "",
      "Ürün Kartı": base ? `${base.replace(/\/+$/, "")}/msc/${r.id}` : `/msc/${r.id}`,
    };
  });
  const bytes = exportExcelRows(data.length ? data : [{ "Ürün": "Eşleşen ürün yok" }]);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="pivo-asistan-urunler-${day}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
